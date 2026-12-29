import XCTest

@MainActor
final class NeighborhoodTests: XCTestCase {
    private func launch(_ scene: String, fresh: Bool = true) -> XCUIApplication {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchEnvironment["HOLA_SCENE"] = scene
        if fresh { app.launchEnvironment["HOLA_FRESH"] = "1" }
        app.launch()
        return app
    }

    private func tap(_ id: String, _ app: XCUIApplication, file: StaticString = #filePath, line: UInt = #line) {
        let button = app.buttons[id].firstMatch
        XCTAssertTrue(button.waitForExistence(timeout: 9), "Missing button \(id)", file: file, line: line)
        button.tap()
    }

    func testFirstNightAndLaundry() {
        let app = launch("en-home")
        app.swipeUp()
        tap("welcome", app)
        XCTAssertTrue(app.staticTexts["Your first night"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.images["link-qr"].waitForExistence(timeout: 12))
        tap("find-laundry", app)
        XCTAssertTrue(app.buttons["stand-demo-brisa"].waitForExistence(timeout: 8))
        XCTAssertFalse(app.buttons["stand-demo-sol"].exists)
    }

    func testBudgetToSpanishOrderAndRelaunch() {
        let app = launch("en-home")
        tap("budget", app)
        tap("apply-budget", app)
        tap("stand-demo-sol", app)
        tap("pick-meals", app)
        XCTAssertTrue(app.staticTexts["$50 MXN left"].waitForExistence(timeout: 8))
        tap("show-ticket", app)
        let card = app.descendants(matching: .any).matching(identifier: "order-card").firstMatch
        XCTAssertTrue(card.waitForExistence(timeout: 8))
        XCTAssertTrue(card.label.contains("2 × Orden de 3 tacos al pastor"))
        XCTAssertTrue(card.label.contains("Total estimado $150 MXN"))
        XCTAssertTrue(card.label.contains("EJEMPLO"))
        XCTAssertFalse(app.buttons["Review in WhatsApp"].exists)
        tap("save-order", app)
        XCTAssertTrue(app.buttons["save-order"].label.contains("Order saved"))
        app.terminate()
        let reopened = launch("es-home", fresh: false)
        tap("tab-2", reopened)
        XCTAssertTrue(reopened.staticTexts["Guardados"].waitForExistence(timeout: 8))
        XCTAssertTrue(reopened.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Mi pedido")).firstMatch.waitForExistence(timeout: 6))
    }

    func testBudgetKeepsTheRequestedDish() {
        let app = launch("en-home")
        tap("search-toggle", app)
        let search = app.textFields["neighborhood-query"]
        XCTAssertTrue(search.waitForExistence(timeout: 10))
        search.tap()
        search.typeText("mushroom quesadillas\n")
        XCTAssertTrue(app.buttons["stand-demo-milpa"].waitForExistence(timeout: 10))
        tap("budget", app)
        tap("apply-budget", app)
        XCTAssertTrue(app.staticTexts["No matches"].waitForExistence(timeout: 9))
        XCTAssertFalse(app.buttons["stand-demo-milpa"].exists)
        XCTAssertFalse(app.buttons["stand-demo-sol"].exists)
    }

    func testOwnerRainPauseChangesCustomerView() {
        let app = launch("es-home")
        tap("merchant", app)
        tap("desk-practice", app)
        tap("simulate-rain", app)
        tap("apply-status", app)
        tap("preview-stand", app)
        XCTAssertTrue(app.staticTexts["Este negocio está en pausa. Revisa el menú o prueba otra opción."].waitForExistence(timeout: 8))
        XCTAssertFalse(app.buttons["+1 Orden de 3 tacos al pastor"].exists)
        app.swipeUp()
        XCTAssertTrue(app.staticTexts["Otra opción cerca"].waitForExistence(timeout: 8))
    }

    func testTomorrowHoursDoNotChangeCurrentAvailability() {
        let app = launch("en-merchant")
        tap("desk-practice", app)
        tap("Hours", app)
        tap("Closed", app)
        tap("apply-schedule", app)
        tap("preview-stand", app)
        XCTAssertTrue(app.staticTexts["Tomorrow · Closed"].waitForExistence(timeout: 9))
        XCTAssertTrue(app.buttons["+1 3 tacos al pastor"].waitForExistence(timeout: 7))
    }

    func testManualPriceAndPrivateCash() {
        let app = launch("en-counter")
        tap("Build an order", app)
        tap("quick-Taco al pastor", app)
        let price = app.textFields["unit-price"]
        XCTAssertTrue(price.waitForExistence(timeout: 6))
        price.tap()
        price.typeText("35")
        if app.toolbars.buttons["Done"].firstMatch.exists && app.toolbars.buttons["Done"].firstMatch.isHittable { app.toolbars.buttons["Done"].firstMatch.tap() }
        tap("add-custom", app)
        let cash = app.textFields["cash-on-hand"]
        XCTAssertTrue(cash.waitForExistence(timeout: 7))
        cash.tap()
        cash.typeText("100")
        if app.toolbars.buttons["Done"].firstMatch.exists && app.toolbars.buttons["Done"].firstMatch.isHittable { app.toolbars.buttons["Done"].firstMatch.tap() }
        XCTAssertTrue(app.staticTexts["$65 MXN change"].waitForExistence(timeout: 8))
        tap("manual-card", app)
        let card = app.descendants(matching: .any).matching(identifier: "order-card").firstMatch
        XCTAssertTrue(card.waitForExistence(timeout: 8))
        XCTAssertTrue(card.label.contains("Taco al pastor") && card.label.contains("Total estimado $35 MXN"))
        XCTAssertFalse(card.label.contains("$100") || card.label.contains("$65") || card.label.contains("EJEMPLO"))
        tap("dismiss-sheet", app)
        tap("save-counter", app)
        tap("save-local-order", app)
        XCTAssertTrue(app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "Saved on this iPhone")).firstMatch.waitForExistence(timeout: 8))
        app.terminate()
        let reopened = launch("en-home", fresh: false)
        tap("tab-2", reopened)
        tap("review-personal", reopened)
        XCTAssertTrue(reopened.textFields["check-price-0"].waitForExistence(timeout: 8))
        XCTAssertFalse(reopened.buttons["manual-card"].exists)
        tap("accept-prices", reopened)
        XCTAssertTrue(reopened.buttons["manual-card"].waitForExistence(timeout: 9))
        XCTAssertFalse(reopened.staticTexts["$65 MXN change"].exists)
        XCTAssertTrue(reopened.staticTexts["$35 MXN"].exists)
    }

    func testVisitorCanUseOfflineCounter() {
        let app = launch("en-welcome")
        tap("plan-dinner", app)
        XCTAssertTrue(app.staticTexts["One meal each · up to $200 MXN total"].waitForExistence(timeout: 8))
        tap("tab-1", app)
        let phrase = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", "¿Qué les queda?")).firstMatch
        XCTAssertTrue(phrase.waitForExistence(timeout: 8))
        phrase.tap()
        XCTAssertTrue(app.staticTexts["¿Qué les queda?"].waitForExistence(timeout: 8))
    }
}
