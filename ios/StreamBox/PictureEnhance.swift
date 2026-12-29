import Foundation

/// Smart Video Brightness & Night Scene Enhancement 1.0 — iOS / iPadOS.
///
/// WHY THIS WORKS ON iOS WHERE YOU MIGHT EXPECT IT NOT TO
/// -----------------------------------------------------
/// A WKWebView cannot reach into a cross-origin provider iframe's document,
/// so a naive "apply a filter to the video" fails for exactly the same reason
/// it fails on the web. But the StreamBox web app itself runs INSIDE this
/// WKWebView, and the filter the web build uses is plain CSS on the provider
/// IFRAME ELEMENT — declared in the web app's OWN document, which is
/// same-origin with the CSS we inject.
///
/// So this module injects the identical CSS + SVG tone-curve definitions into
/// the page, targeting `#playerBox #player` (and `#hlsVideo` / `#hlsCanvas`).
/// The browser composites the iframe's rendered output as an element, so the
/// enhancement reaches inside cross-origin provider embeds, their controls and
/// their captions alike — the same mechanism verified in `tools/venc-test.html`.
///
/// THE SAFETY RULE, CARRIED FROM THE WEB BUILD AND QA-LOCKED THERE:
/// the filter goes on the VIDEO SURFACE only, NEVER on `#playerBox`.
/// `#capOverlay` (our subtitles) and `#ctlBar` (our controls) are SIBLINGS of
/// `#player`, so filtering `#player` leaves them untouched. A filter on
/// `#playerBox` would dim our captions AND break the fullscreen fallback
/// geometry.
///
/// Device screen brightness (`UIScreen.main.brightness`) is deliberately NEVER
/// used: the brief requires the displayed VIDEO to improve, not the backlight.
///
/// AVPlayer (the opt-in direct-media path) is NOT covered here — see
/// `compatNote` — so it is reported honestly rather than assumed.
enum PictureEnhance {

    enum Preset: String, CaseIterable {
        case original = "original"
        case auto = "auto"
        case cinema = "cinema"
        case nightvision = "nightvision"
        case cam = "cam"
        case maxvis = "maxvis"
        case custom = "custom"

        var label: String {
            switch self {
            case .original: return "Original"
            case .auto: return "Smart Auto"
            case .cinema: return "Cinema Plus"
            case .nightvision: return "Night Vision"
            case .cam: return "CAM Enhance"
            case .maxvis: return "Maximum Visibility"
            case .custom: return "Custom"
            }
        }
    }

    /// Full parameter set. Every field has an explicit neutral value so
    /// "Original" can restore the source exactly.
    struct Params: Equatable {
        var brightness: Double = 1
        var contrast: Double = 1
        /// USER-FACING: higher = brighter. Internally the transfer exponent is
        /// 1/gamma, because a gamma curve with exponent < 1 lifts shadows.
        var gamma: Double = 1
        var shadowRecovery: Double = 0
        var highlightProtection: Double = 0
        var saturation: Double = 1
    }

    static func preset(_ p: Preset) -> Params {
        switch p {
        case .original: return Params()
        case .auto: return Params(contrast: 1.02, gamma: 1.18, shadowRecovery: 0.42,
                                  highlightProtection: 0.55, saturation: 1.02)
        case .cinema: return Params(contrast: 1.04, gamma: 1.14, shadowRecovery: 0.30,
                                    highlightProtection: 0.75)
        case .nightvision: return Params(brightness: 1.03, contrast: 1.05, gamma: 1.55,
                                         shadowRecovery: 0.72, highlightProtection: 0.80, saturation: 1.04)
        case .cam: return Params(brightness: 1.02, contrast: 1.08, gamma: 1.40,
                                 shadowRecovery: 0.62, highlightProtection: 0.65, saturation: 1.02)
        case .maxvis: return Params(brightness: 1.06, contrast: 1.06, gamma: 1.95,
                                    shadowRecovery: 0.90, highlightProtection: 0.70, saturation: 1.06)
        case .custom: return Params()
        }
    }

    static func clamp(_ p: Params) -> Params {
        var c = p
        c.brightness = min(max(c.brightness, 0.5), 2.5)
        c.contrast = min(max(c.contrast, 0.5), 1.5)
        c.gamma = min(max(c.gamma, 0.5), 2.5)
        c.shadowRecovery = min(max(c.shadowRecovery, 0), 1)
        c.highlightProtection = min(max(c.highlightProtection, 0), 1)
        c.saturation = min(max(c.saturation, 0), 2)
        return c
    }

    /// True when the set changes nothing — used so Original REMOVES the effect
    /// instead of applying an identity filter (which still costs a GPU pass
    /// and can alter compositing).
    static func isIdentity(_ p: Params) -> Bool {
        let c = clamp(p)
        return abs(c.brightness - 1) < 1e-9
            && abs(c.contrast - 1) < 1e-9
            && abs(c.gamma - 1) < 1e-9
            && c.shadowRecovery < 1e-9
            && c.highlightProtection < 1e-9
            && abs(c.saturation - 1) < 1e-9
    }

    /// Scale every deviation from neutral by `strength` (0...1).
    static func withStrength(_ p: Params, _ strength: Double) -> Params {
        let s = min(max(strength, 0), 1)
        func lerp(_ a: Double, _ b: Double) -> Double { a + (b - a) * s }
        var c = p
        c.brightness = lerp(1, p.brightness)
        c.contrast = lerp(1, p.contrast)
        c.gamma = lerp(1, p.gamma)
        c.saturation = lerp(1, p.saturation)
        c.shadowRecovery = p.shadowRecovery * s
        c.highlightProtection = p.highlightProtection * s
        return clamp(c)
    }

    // MARK: - The tone curve (same maths as venhance1.js and PictureEnhance.kt)

    /// `points` control points of the luminance transfer curve over [0,1].
    ///
    /// The web suite found two real bugs in this curve and both fixes are
    /// carried here: the shadow-recovery toe must be 0 at pure black (or
    /// blacks render grey), and the curve must stay monotonic (or tones
    /// invert and the picture looks solarised).
    static func toneCurve(_ p: Params, points: Int = 17) -> [Double] {
        let n = min(max(points, 5), 65)
        let c = clamp(p)
        let exp = 1.0 / max(c.gamma, 0.01)
        var out = [Double](repeating: 0, count: n)
        for i in 0..<n {
            let x = Double(i) / Double(n - 1)
            var y = pow(x, exp)                       // 1. gamma bend
            if c.shadowRecovery > 0 {                 // 2. lift dark detail, 0 at black
                let toe = pow(x, 0.45) * pow(1 - x, 2.5)
                y += c.shadowRecovery * 0.55 * toe * (1 - y)
            }
            if c.highlightProtection > 0 {            // 3. soft knee, protect lamps
                let shoulder = pow(x, 3.2)
                y += c.highlightProtection * shoulder * (x - y)
            }
            out[i] = min(max(y, 0), 1)
        }
        for i in 1..<n where out[i] < out[i - 1] { out[i] = out[i - 1] }
        return out
    }

    static func applyCurve(_ x: Double, _ curve: [Double]) -> Double {
        let c = curve.isEmpty ? toneCurve(Params()) : curve
        let n = c.count
        let t = min(max(x, 0), 1) * Double(n - 1)
        let i = Int(t)
        let f = t - Double(i)
        if i >= n - 1 { return c[n - 1] }
        return c[i] * (1 - f) + c[i + 1] * f
    }

    /// The gamma convention in one place, so the UI can never contradict it.
    static let gammaNote = "higher = brighter"

    // MARK: - CSS + SVG generation

    static func filterId(_ p: Params) -> String {
        // stable id so repeated applies replace one <filter>, never leak nodes
        let v = tableValues(p)
        var h: UInt32 = 2166136261
        for b in v.utf8 { h = (h ^ UInt32(b)) &* 16777619 }
        return "sbVenhIOS" + String(h, radix: 36)
    }

    static func tableValues(_ p: Params, points: Int = 17) -> String {
        toneCurve(p, points: points).map { String(format: "%.4f", $0) }.joined(separator: " ")
    }

    /// The CSS `filter` value for the video surface. "none" when identity.
    static func cssFilter(_ p: Params) -> String {
        let c = clamp(p)
        if isIdentity(c) { return "none" }
        var parts: [String] = []
        if abs(c.gamma - 1) > 1e-9 || c.shadowRecovery > 1e-9 || c.highlightProtection > 1e-9 {
            parts.append("url(#" + filterId(c) + ")")
        }
        if abs(c.brightness - 1) > 1e-9 { parts.append(String(format: "brightness(%.4f)", c.brightness)) }
        if abs(c.contrast - 1) > 1e-9 { parts.append(String(format: "contrast(%.4f)", c.contrast)) }
        if abs(c.saturation - 1) > 1e-9 { parts.append(String(format: "saturate(%.4f)", c.saturation)) }
        return parts.isEmpty ? "none" : parts.joined(separator: " ")
    }

    /// The SVG <filter> definition needed for the tone curve.
    static func svgDefs(_ p: Params) -> String {
        let c = clamp(p)
        if isIdentity(c) { return "" }
        guard abs(c.gamma - 1) > 1e-9 || c.shadowRecovery > 1e-9 || c.highlightProtection > 1e-9 else { return "" }
        let tv = tableValues(c)
        return "<filter id=\"" + filterId(c) + "\" color-interpolation-filters=\"sRGB\">"
            + "<feComponentTransfer>"
            + "<feFuncR type=\"table\" tableValues=\"" + tv + "\"/>"
            + "<feFuncG type=\"table\" tableValues=\"" + tv + "\"/>"
            + "<feFuncB type=\"table\" tableValues=\"" + tv + "\"/>"
            + "</feComponentTransfer></filter>"
    }

    // MARK: - Injected JavaScript

    /// The JS that installs / removes the enhancement inside the page.
    /// Idempotent: it replaces its own style + defs rather than accumulating.
    static func injectedJS(_ p: Params, on: Bool) -> String {
        let c = clamp(p)
        if !on || isIdentity(c) {
            return """
            (function(){
              try {
                var ids=['player','hlsVideo','hlsCanvas'];
                for (var i=0;i<ids.length;i++){ var e=document.getElementById(ids[i]); if(e){ e.style.removeProperty('filter'); } }
                var d=document.getElementById('sbPicDefsIOS'); if(d){ d.innerHTML=''; }
              } catch(err){}
            })();
            """
        }
        let css = cssFilter(c)
        let defs = svgDefs(c)
        let jsDefs = defs
            .replacingOccurrences(of: "\\", with: "\\\\")
            .replacingOccurrences(of: "'", with: "\\'")
            .replacingOccurrences(of: "\n", with: "")
        let jsCss = css.replacingOccurrences(of: "'", with: "\\'")
        return """
        (function(){
          try {
            var defs='\(jsDefs)';
            var host=document.getElementById('sbPicDefsIOS');
            if(!host){
              host=document.createElement('div');
              host.id='sbPicDefsIOS';
              host.setAttribute('aria-hidden','true');
              host.style.cssText='position:absolute;width:0;height:0;overflow:hidden;pointer-events:none';
              document.body.appendChild(host);
            }
            host.innerHTML = defs ? ('<svg width="0" height="0" style="position:absolute" aria-hidden="true">'+defs+'</svg>') : '';
            var css='\(jsCss)';
            var ids=['player','hlsVideo','hlsCanvas'];
            for (var i=0;i<ids.length;i++){
              var e=document.getElementById(ids[i]);
              if(e){ e.style.filter = (css==='none') ? '' : css; }
            }
          } catch(err){}
        })();
        """
    }

    /// Honest capability note. Never claims more than this build does.
    static func compatNote() -> String {
        return "The picture is enhanced inside the player, so it reaches provider embeds, their controls and their captions. StreamBox captions and menus are never affected, and device brightness is never changed. Applies to embedded playback; the optional native AVPlayer path is not filtered."
    }
}
