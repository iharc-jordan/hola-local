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
        let done=app.buttons[field.hasPrefix("sales-") ? "sales-keyboard-done" : "setup-done"].firstMatch
        if done.exists && done.isHittable { done.tap() }
    }

    func testOrganizerConsentAndPrivateHandoff() async throws {
        #if HOLA_SQL_CHECK
        let app=start("en-merchant-organizer-sql")
        #else
        let app=start("en-merchant-organizer")
        #endif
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
        #if HOLA_SQL_CHECK
        // Read only this fictional QR from the display, not the app's model.
        let scan = app.images["organizer-owner-qr"].firstMatch.screenshot().pngRepresentation
        #endif
        tap("organizer-show-pin",app)
        XCTAssertTrue(app.staticTexts["organizer-pin"].waitForExistence(timeout:8))
        XCTAssertFalse(app.images["organizer-public-qr"].exists)
        #if HOLA_SQL_CHECK
        XCTAssertFalse(app.images["organizer-owner-qr"].exists)
        let spoken = app.staticTexts["organizer-pin"].firstMatch.label
        let scanner = URL(string: "http://127.0.0.1:46907/scan")!
        var request = URLRequest(url: scanner, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 150)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("simulator", forHTTPHeaderField: "x-hola-check")
        request.httpBody = try JSONSerialization.data(withJSONObject: [
            "image": scan.base64EncodedString(), "pin": spoken
        ])
        let session = URLSession(configuration: .ephemeral)
        defer { session.invalidateAndCancel() }
        let (_, response) = try await session.data(for: request)
        XCTAssertEqual((response as? HTTPURLResponse)?.statusCode, 200, "Mobile web handoff failed")
        let completed = app.descendants(matching: .any)["organizer-business-name"].firstMatch
        let refreshed = completed.waitForExistence(timeout: 22)
        if !refreshed { recordScreen("after-browser-claim") }
        XCTAssertTrue(refreshed, "Organizer should see who claimed the stand")
        if refreshed { XCTAssertTrue(completed.label.contains("Test Stand")) }
        XCTAssertFalse(app.images["organizer-public-qr"].exists)
        #endif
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
        let updated = app.staticTexts["owner-success"].firstMatch.waitForExistence(timeout:10)
        if !updated { recordScreen("notice-after-save") }
        XCTAssertTrue(updated)
        tap("owner-dismiss-message",app)
        tap("owner-book",app)
        tap("sales-open",app)
        tap("sales-open-save",app)
        tap("sales-sale",app)
        XCTAssertTrue(app.buttons["sales-plus-pastor"].waitForExistence(timeout:8))
        tap("sales-plus-pastor",app)
        XCTAssertTrue(app.buttons["sales-sale-save"].firstMatch.waitForExistence(timeout:8))
    }

    #if HOLA_SQL_CHECK
    // Swift forms submit real amounts and revisions to an isolated instance
    // of the production desk, ledger and SQL migrations.
    func testShiftWithAnotherDeviceAndDatabase() {
        let app = start("en-merchant-owner-sql")
        @MainActor func expectText(_ key: String, _ text: String, line: UInt = #line) {
            let node = app.descendants(matching: .any)[key].firstMatch
            let exists = node.waitForExistence(timeout: 12)
            if !exists || !node.label.contains(text) { recordScreen("check-" + key) }
            XCTAssertTrue(exists, "Missing \(key)", line: line)
            if exists { XCTAssertTrue(node.label.contains(text), "Unexpected \(key) value \(node.label)", line: line) }
        }
        @MainActor func verifySaved(_ text: String) {
            expectText("sales-success", text)
            tap("sales-dismiss-message", app)
        }
        tap("owner-account", app)
        tap("desk-assistance", app)
        expectText("desk-assistance-status", "Enabled")
        tap("desk-back", app)
        tap("desk-back", app)
        tap("owner-book", app)
        tap("sales-open", app)
        enter("200", "sales-opening", app)
        tap("sales-open-save", app)
        verifySaved("Shift opened")
        // The second device now changes the unit price from 24 to 27.
        tap("sales-sale", app)
        tap("sales-plus-pastor", app)
        tap("sales-plus-pastor", app)
        enter("100", "sales-tendered", app)
        expectText("sales-change", "$46")
        tap("sales-sale-save", app)
        verifySaved("Sale recorded")
        tap("sales-expense", app)
        enter("18.50", "sales-amount", app)
        tap("sales-category-supplies", app)
        tap("sales-expense-save", app)
        verifySaved("Expense recorded")
        tap("sales-close", app)
        enter("235.50", "sales-counted", app)
        expectText("sales-difference", "$0")
        tap("sales-close-save", app)
        verifySaved("Shift closed")
        tap("sales-week", app)
        expectText("sales-week-sales", "$54")
        expectText("sales-week-expenses", "$18.50")
    }
    #endif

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
