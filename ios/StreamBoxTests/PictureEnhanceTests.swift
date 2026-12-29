import XCTest
@testable import StreamBox

/// Smart Video Brightness & Night Scene Enhancement 1.0 — iOS engine tests.
///
/// The same assertions the web and Android suites make, plus the iOS-specific
/// contracts: the injected CSS must target the VIDEO SURFACE and never
/// `#playerBox` (our captions and control bar are siblings of `#player`), the
/// gamma convention must be stated, and device brightness must never be used.
/// Pure logic - no network, no simulator UI.
final class PictureEnhanceTests: XCTestCase {

    // MARK: - Presets and ranges

    func testEveryPresetIsInsideItsDocumentedRange() {
        for p in PictureEnhance.Preset.allCases {
            let c = PictureEnhance.clamp(PictureEnhance.preset(p))
            XCTAssertTrue(c.brightness >= 0.5 && c.brightness <= 2.5, "\(p) brightness")
            XCTAssertTrue(c.contrast >= 0.5 && c.contrast <= 1.5, "\(p) contrast")
            XCTAssertTrue(c.gamma >= 0.5 && c.gamma <= 2.5, "\(p) gamma")
            XCTAssertTrue(c.shadowRecovery >= 0 && c.shadowRecovery <= 1, "\(p) shadow")
            XCTAssertTrue(c.highlightProtection >= 0 && c.highlightProtection <= 1, "\(p) highlight")
            XCTAssertTrue(c.saturation >= 0 && c.saturation <= 2, "\(p) saturation")
        }
    }

    func testSevenModesExistAndRoundTrip() {
        XCTAssertEqual(PictureEnhance.Preset.allCases.count, 7)
        for p in PictureEnhance.Preset.allCases {
            XCTAssertEqual(PictureEnhance.Preset(rawValue: p.rawValue), p)
        }
        XCTAssertEqual(PictureEnhance.Preset(rawValue: "nonsense"), nil)
    }

    // MARK: - Original is a true identity

    func testOriginalIsAnIdentityAndEmitsNoFilter() {
        let p = PictureEnhance.preset(.original)
        XCTAssertTrue(PictureEnhance.isIdentity(p))
        XCTAssertEqual(PictureEnhance.cssFilter(p), "none")
        XCTAssertEqual(PictureEnhance.svgDefs(p), "")
    }

    func testNeutralCustomSetIsAlsoIdentity() {
        XCTAssertTrue(PictureEnhance.isIdentity(PictureEnhance.Params()))
    }

    // MARK: - The tone curve

    func testCurveIsBoundedAndMonotonic() {
        let c = PictureEnhance.toneCurve(PictureEnhance.preset(.nightvision), points: 33)
        for v in c { XCTAssertTrue(v >= 0 && v <= 1, "curve point \(v) in [0,1]") }
        for i in 1..<c.count { XCTAssertTrue(c[i] >= c[i - 1] - 1e-12, "monotonic at \(i)") }
    }

    func testPureBlackStaysBlackOnEveryPreset() {
        for p in PictureEnhance.Preset.allCases {
            let c = PictureEnhance.toneCurve(PictureEnhance.preset(p), points: 33)
            XCTAssertTrue(c[0] < 0.12, "\(p) must keep black black, was \(c[0])")
        }
    }

    func testShadowsImproveFarMoreThanHighlights() {
        let c = PictureEnhance.toneCurve(PictureEnhance.preset(.nightvision), points: 33)
        let darkGain = PictureEnhance.applyCurve(0.08, c) / 0.08
        let brightGain = PictureEnhance.applyCurve(0.85, c) / 0.85
        XCTAssertTrue(darkGain > brightGain * 1.8,
                      "dark x\(darkGain) must exceed bright x\(brightGain)")
    }

    func testMidtonesImproveModerately() {
        let c = PictureEnhance.toneCurve(PictureEnhance.preset(.nightvision), points: 33)
        let darkGain = PictureEnhance.applyCurve(0.08, c) / 0.08
        let midGain = PictureEnhance.applyCurve(0.5, c) / 0.5
        let brightGain = PictureEnhance.applyCurve(0.85, c) / 0.85
        XCTAssertTrue(midGain > brightGain && midGain < darkGain,
                      "mid x\(midGain) between bright x\(brightGain) and dark x\(darkGain)")
    }

    func testHighlightProtectionPullsShoulderBackWithoutUndoingShadowLift() {
        let withHp = PictureEnhance.toneCurve(PictureEnhance.preset(.nightvision), points: 33)
        let noHp = PictureEnhance.toneCurve(
            PictureEnhance.Params(gamma: 1.55, shadowRecovery: 0.72, highlightProtection: 0), points: 33)
        let hpTop = PictureEnhance.applyCurve(0.97, withHp)
        let noHpTop = PictureEnhance.applyCurve(0.97, noHp)
        XCTAssertTrue(hpTop < noHpTop, "protection must pull highlights back (\(hpTop) < \(noHpTop))")
        XCTAssertTrue(hpTop <= 1.0, "and never clip above 1")
        XCTAssertTrue(PictureEnhance.applyCurve(0.08, withHp) >= PictureEnhance.applyCurve(0.08, noHp) * 0.98,
                      "but leave the shadow lift intact")
    }

    func testApplyCurveInterpolatesAndClamps() {
        let c = PictureEnhance.toneCurve(PictureEnhance.preset(.cinema), points: 33)
        XCTAssertEqual(PictureEnhance.applyCurve(0, c), c[0], accuracy: 1e-9)
        XCTAssertEqual(PictureEnhance.applyCurve(1, c), c[c.count - 1], accuracy: 1e-9)
        XCTAssertTrue((0...1).contains(PictureEnhance.applyCurve(0.5, c)))
        XCTAssertTrue((0...1).contains(PictureEnhance.applyCurve(0.5, [])))
    }

    // MARK: - Gamma convention

    func testHigherGammaIsBrighterAndTheConventionIsStated() {
        let lo = PictureEnhance.toneCurve(PictureEnhance.Params(gamma: 1), points: 33)
        let hi = PictureEnhance.toneCurve(PictureEnhance.Params(gamma: 1.8), points: 33)
        XCTAssertTrue(PictureEnhance.applyCurve(0.25, hi) > PictureEnhance.applyCurve(0.25, lo))
        XCTAssertTrue(PictureEnhance.applyCurve(0.5, hi) > PictureEnhance.applyCurve(0.5, lo))
        XCTAssertTrue(PictureEnhance.gammaNote.contains("brighter"))
    }

    // MARK: - Strength

    func testStrengthScalesDeviationFromNeutral() {
        let base = PictureEnhance.preset(.maxvis)
        let zero = PictureEnhance.withStrength(base, 0)
        XCTAssertEqual(zero.gamma, 1, accuracy: 1e-9)
        XCTAssertEqual(zero.shadowRecovery, 0, accuracy: 1e-9)
        let half = PictureEnhance.withStrength(base, 0.5)
        XCTAssertTrue(half.gamma > 1 && half.gamma < base.gamma)
        XCTAssertEqual(PictureEnhance.withStrength(base, 1).gamma, base.gamma, accuracy: 1e-9)
    }

    // MARK: - CSS / SVG generation and the SAFETY invariant

    func testCssFilterUsesTheToneCurveAndHonestNone() {
        let p = PictureEnhance.preset(.nightvision)
        let css = PictureEnhance.cssFilter(p)
        XCTAssertTrue(css.contains("url(#"), "Night Vision must use the SVG tone curve")
        XCTAssertTrue(css.contains("brightness(") || css.contains("contrast("))
        XCTAssertTrue(PictureEnhance.svgDefs(p).contains("type=\"table\""))
        XCTAssertTrue(PictureEnhance.svgDefs(p).contains(PictureEnhance.filterId(p)))
        XCTAssertEqual(PictureEnhance.cssFilter(PictureEnhance.preset(.original)), "none")
    }

    /// THE critical safety invariant. Our subtitle overlay (#capOverlay) and
    /// control bar (#ctlBar) are SIBLINGS of #player, so a filter on #player
    /// leaves them alone. A filter on #playerBox would dim our captions and
    /// break the fullscreen fallback - so it must never appear.
    func testInjectedJsTargetsVideoSurfaceAndNeverPlayerBox() {
        let js = PictureEnhance.injectedJS(PictureEnhance.preset(.nightvision), on: true)
        XCTAssertTrue(js.contains("'player'"), "must target the provider iframe")
        XCTAssertTrue(js.contains("'hlsVideo'"), "must target the owned video")
        XCTAssertFalse(js.contains("'playerBox'"),
                       "SAFETY: never filter #playerBox - captions and controls are its siblings")
        XCTAssertTrue(js.contains("style.filter"))
    }

    func testOriginalJsRemovesTheFilterEntirely() {
        let js = PictureEnhance.injectedJS(PictureEnhance.preset(.original), on: false)
        XCTAssertTrue(js.contains("removeProperty('filter')"),
                      "Original must REMOVE the filter, not apply an identity one")
        XCTAssertFalse(js.contains("url(#"))
    }

    func testInjectedJsIsIdempotentAndEscaped() {
        let p = PictureEnhance.preset(.nightvision)
        let a = PictureEnhance.injectedJS(p, on: true)
        let b = PictureEnhance.injectedJS(p, on: true)
        XCTAssertEqual(a, b, "same params must produce the same JS (no node leaks)")
        XCTAssertTrue(a.contains("sbPicDefsIOS"), "must replace its own defs host")
    }

    // MARK: - Hostile input

    func testHostileInputCannotProduceNonsense() {
        var wild = PictureEnhance.Params()
        wild.brightness = 99
        wild.contrast = -5
        wild.gamma = 0
        wild.shadowRecovery = 7
        let c = PictureEnhance.clamp(wild)
        XCTAssertTrue(c.brightness <= 2.5)
        XCTAssertTrue(c.contrast >= 0.5)
        XCTAssertTrue(c.gamma >= 0.5)
        XCTAssertTrue(c.shadowRecovery <= 1)
        let nan = PictureEnhance.clamp(PictureEnhance.Params(gamma: Double.nan))
        XCTAssertTrue(nan.gamma.isFinite)
    }

    func testCompatNoteIsHonest() {
        let note = PictureEnhance.compatNote()
        XCTAssertTrue(note.contains("provider embeds"))
        XCTAssertTrue(note.contains("captions"))
        XCTAssertTrue(note.contains("device brightness is never changed"))
        XCTAssertTrue(note.contains("AVPlayer path is not filtered"),
                      "must state honestly that the native AVPlayer path is not covered")
    }
}
