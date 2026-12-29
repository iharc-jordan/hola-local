import XCTest

@MainActor
final class DeskTests: XCTestCase {
    private func start(_ scene:String) -> XCUIApplication {
        continueAfterFailure = false
        let app=XCUIApplication()
        app.launchEnvironment["HOLA_SCENE"]=scene
        app.launchEnvironment["HOLA_FRESH"]="1"
        app.launch()
        return app
    }

    // Only the offline, fictional simulator scene is running in these tests.
    private func recordScreen(_ label: String) {
        let shot = XCTAttachment(data: XCUIScreen.main.screenshot().pngRepresentation,
                                 uniformTypeIdentifier: "public.png")
        shot.name = label + ".png"
        shot.lifetime = .deleteOnSuccess
        add(shot)
    }

    private func tap(_ id:String,_ app:XCUIApplication,file:StaticString=#filePath,line:UInt=#line) {
        let target=app.buttons[id].firstMatch
        let found = target.waitForExistence(timeout:12)
        if !found { recordScreen("missing-"+id) }
        XCTAssertTrue(found,"Missing \(id)",file:file,line:line)
        target.tap()
    }

    private func enter(_ text:String,_ field:String,_ app:XCUIApplication) {
        let input=app.textFields[field].firstMatch
        XCTAssertTrue(input.waitForExistence(timeout:8),"Missing \(field)")
        input.tap()
        input.typeText(text)
        if app.buttons["setup-done"].exists { app.buttons["setup-done"].firstMatch.tap() }
    }

    func testOrganizerConsentAndPrivateHandoff() {
        let app=start("en-merchant-organizer")
        tap("organizer-new",app)
        enter("Test Stand","setup-name",app)
        tap("setup-next",app)
        tap("setup-template-pastor",app)
        enter("25","setup-price-0",app)
        tap("setup-next",app)
        enter("At the blue awning","setup-landmark",app)
        enter("Every night","setup-hours",app)
        tap("setup-payment-cash",app)
        tap("setup-review",app)
        let issue=app.buttons["organizer-issue"].firstMatch
        XCTAssertTrue(issue.waitForExistence(timeout:8))
        XCTAssertFalse(issue.isEnabled)
        tap("organizer-consent",app)
        recordScreen("consent")
        XCTAssertTrue(issue.isEnabled)
        tap("organizer-consent",app)
        XCTAssertFalse(issue.isEnabled)
        tap("organizer-consent",app)
        XCTAssertTrue(issue.isEnabled)
        tap("organizer-issue",app)
        let issued = app.images["organizer-owner-qr"].firstMatch.waitForExistence(timeout:12)
        if !issued { recordScreen("handoff") }
        XCTAssertTrue(issued)
        XCTAssertFalse(app.staticTexts["organizer-pin"].exists)
        tap("organizer-show-pin",app)
        XCTAssertTrue(app.staticTexts["organizer-pin"].waitForExistence(timeout:8))
        XCTAssertFalse(app.images["organizer-public-qr"].exists)
    }

    func testWeekIsAvailableBeforeOpeningTheTill() {
        let app=start("es-merchant-owner")
        tap("owner-book",app)
        tap("sales-week",app)
        XCTAssertTrue(app.descendants(matching:.any)["sales-week-report"].firstMatch.waitForExistence(timeout:10))
        XCTAssertTrue(app.descendants(matching:.any)["sales-week-empty"].firstMatch.waitForExistence(timeout:10))
    }

    func testOwnerCanOpenAndStartShift() {
        let app=start("es-merchant-owner")
        tap("owner-status-open",app)
        tap("owner-publish",app)
        XCTAssertTrue(app.staticTexts["owner-success"].firstMatch.waitForExistence(timeout:8))
        tap("owner-dismiss-message",app)
        tap("owner-book",app)
        tap("sales-open",app)
        tap("sales-open-save",app)
        tap("sales-sale",app)
        XCTAssertTrue(app.buttons["sales-plus-pastor"].waitForExistence(timeout:8))
        tap("sales-plus-pastor",app)
        XCTAssertTrue(app.buttons["sales-sale-save"].firstMatch.waitForExistence(timeout:8))
    }

    func testOwnerCanEndAPrivateMenuPreview() {
        let app=start("es-merchant-owner")
        tap("owner-trial",app)
        tap("owner-trial-create",app)
        let qr=app.images["owner-trial-qr"].firstMatch
        XCTAssertTrue(qr.waitForExistence(timeout:12))
        tap("owner-trial-end",app)
        XCTAssertTrue(app.descendants(matching:.any)["owner-trial-ended"].firstMatch.waitForExistence(timeout:10))
        XCTAssertFalse(qr.exists)
    }

    func testDeliveryExamplesCanBeClearedWithoutLeavingPractice() {
        let app=start("es-merchant-owner")
        tap("owner-channels",app)
        tap("channels-practice",app)
        tap("channels-practice-examples",app)
        let all=app.descendants(matching:.any)
        let uber=all["channels-practice-preview-uberEats"].firstMatch
        let rappi=all["channels-practice-preview-rappi"].firstMatch
        XCTAssertTrue(uber.waitForExistence(timeout:8))
        XCTAssertTrue(rappi.waitForExistence(timeout:8))
        tap("channels-practice-clear-uberEats",app)
        XCTAssertFalse(uber.exists)
        XCTAssertTrue(rappi.exists)
        tap("channels-practice-reset",app)
        XCTAssertFalse(rappi.exists)
    }

    func testInPersonRecoveryNeedsOwnerPassword() {
        let app=start("es-merchant-owner")
        tap("owner-account",app)
        tap("desk-assistance",app)
        let button=app.buttons["desk-assistance-confirm"].firstMatch
        XCTAssertTrue(button.waitForExistence(timeout:8))
        XCTAssertFalse(button.isEnabled)
        XCTAssertTrue(app.secureTextFields["desk-assistance-current"].firstMatch.waitForExistence(timeout:6))
    }

    func testActivationAndAccountTools() {
        let app=start("en-merchant")
        tap("desk-activate",app)
        XCTAssertTrue(app.descendants(matching:.any)["desk-code"].waitForExistence(timeout:7))
        tap("desk-back",app)
        tap("desk-reset",app)
        XCTAssertTrue(app.textFields["desk-name"].waitForExistence(timeout:7))
        app.terminate()
        let next=start("en-merchant-organizer")
        tap("organizer-account",next)
        XCTAssertTrue(next.buttons["desk-remove"].waitForExistence(timeout:8))
        tap("desk-logout",next)
        XCTAssertTrue(next.buttons["desk-sign-in"].waitForExistence(timeout:8))
    }
}
