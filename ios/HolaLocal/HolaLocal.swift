import SwiftUI
import UIKit

@main
struct HolaLocalApp: App {
    @StateObject private var model = MarketStore()
    var body: some Scene {
        WindowGroup {
            MarketRoot()
                .environmentObject(model)
                .preferredColorScheme(.light)
                .tint(.lagoon)
                .environment(\.locale, Locale(identifier: model.en ? "en_US" : "es_MX"))
        }
    }
}

enum SectionTab: Int, Hashable { case nearby, counter, favorites }
enum Overlay: Identifiable, Equatable {
    case budget, business, helper, welcome, missing
    case qr(URL, String)
    var id: String { String(describing: self) }
}

struct SavedOrder: Codable, Equatable {
    var amounts: [String: Int]
    var prices: [String: Int]
    var names: [String: String]?
}

@MainActor
final class MarketStore: ObservableObject {
    let config: Configuration
    @Published var tab: SectionTab = .nearby
    @Published var overlay: Overlay?
    @Published var path: [String] = []
    @Published var filter = Picks()
    @Published var en: Bool { didSet { UserDefaults.standard.set(en ? "en" : "es", forKey: "language") } }
    @Published var now = Date()
    @Published var online = false
    @Published var refreshing = false
    @Published var checked = false
    @Published var demoOnly = false
    @Published private(set) var real: [Stand] = []
    @Published private(set) var samples: [Stand] = []
    @Published private(set) var hearts: Set<String> = []
    @Published private(set) var orders: [String: SavedOrder] = [:]
    @Published private(set) var usuals: [CounterOrder] = []
    private var linkWaiting: URL?
    private var refreshTime = Date.distantPast
    private var sampleData = Data()
    var demo: Bool { demoOnly || real.isEmpty }
    var list: [Stand] { demo ? samples : real.filter { $0.valid(at: now) } }
    var visible: [Stand] { filter.results(in: list, at: now, online: online) }
    var saved: [Stand] { list.filter { hearts.contains($0.id) || orders[$0.id] != nil } }
    var guestGuide: URL { config.link(english: en, welcome: true, demo: demoOnly) }

    init() {
        let prefs = UserDefaults.standard
        en = prefs.string(forKey: "language").map { $0 == "en" } ?? (Locale.preferredLanguages.first?.hasPrefix("en") == true)
        guard let confURL = Bundle.main.url(forResource: "config", withExtension: "json"),
              let json = try? Data(contentsOf: confURL),
              let configuration = try? JSONDecoder().decode(Configuration.self, from: json) else {
            preconditionFailure("Missing client configuration")
        }
        config = configuration
        if let file = Bundle.main.url(forResource: "demo", withExtension: "json"),
           let data = try? Data(contentsOf: file) {
            sampleData = data
            samples = (try? Stand.examples(data, reference: now)) ?? []
        }
        hearts = Set(prefs.stringArray(forKey: "hearts") ?? [])
        usuals = CounterOrder.stored(prefs.data(forKey: "personal-orders-v1"))
        if let data = prefs.data(forKey: "orders"), let saved = try? JSONDecoder().decode([String: SavedOrder].self, from: data) {
            orders = saved
        }
        #if DEBUG
        if let scene = ProcessInfo.processInfo.environment["HOLA_SCENE"] {
            if ProcessInfo.processInfo.environment["HOLA_FRESH"] == "1" { clearPersonalData() }
            self.checked = true
            self.demoOnly = true
            self.en = scene.contains("en-")
            if scene.contains("detail") || scene.contains("ticket") { path = ["demo-sol"] }
            if scene.contains("counter") { tab = .counter }
            if scene.contains("planner") { filter.budget = Budget() }
            if scene.contains("saved") { tab = .favorites; hearts = ["demo-sol", "demo-milpa"] }
            if scene.contains("repeat") {
                tab = .favorites
                let line = OrderLine(id:UUID().uuidString,spanish:"Taco al pastor",quantity:2,price:35)
                usuals = [CounterOrder(id:UUID(),name:"My taco stop",date:now,lines:[line],requests:["Sin cebolla, por favor."])]
            }
            if scene.contains("merchant") { overlay = .business }
            if scene.contains("welcome") { overlay = .welcome }
        }
        #endif
    }

    func t(_ es: String, _ english: String) -> String { en ? english : es }
    func item(_ id: String) -> Stand? { list.first { $0.id == id } }

    func toggle(_ stand: Stand) {
        if !hearts.insert(stand.id).inserted { hearts.remove(stand.id) }
        UserDefaults.standard.set(Array(hearts), forKey: "hearts")
    }

    func remember(_ stand: Stand, amounts: [String: Int]) {
        let ticket = Ticket(stand, amounts: amounts, now: Date(), online: online)
        guard ticket.ready else { return }
        orders[stand.id] = SavedOrder(amounts: amounts,
            prices: Dictionary(uniqueKeysWithValues: ticket.lines.map { ($0.id, $0.price) }),
            names: Dictionary(uniqueKeysWithValues: ticket.lines.map { ($0.id, $0.spanish) }))
        persistOrders()
    }

    func forget(_ id: String) {
        orders.removeValue(forKey: id)
        persistOrders()
    }

    private func persistOrders() {
        if let data = try? JSONEncoder().encode(orders) { UserDefaults.standard.set(data, forKey: "orders") }
    }

    func savePrivateOrder(_ order: CounterOrder) -> Bool {
        guard order.valid else { return false }
        var newList = usuals.filter { $0.id != order.id }
        guard newList.count < CounterOrder.limit else { return false }
        newList.insert(order, at: 0)
        guard let data = try? JSONEncoder().encode(newList), data.count < 512_000 else { return false }
        UserDefaults.standard.set(data, forKey: "personal-orders-v1")
        usuals = newList
        return true
    }

    func removePrivateOrder(_ id: UUID) {
        usuals.removeAll { $0.id == id }
        UserDefaults.standard.set(try? JSONEncoder().encode(usuals), forKey: "personal-orders-v1")
    }

    func clearPersonalData() {
        usuals.removeAll()
        UserDefaults.standard.removeObject(forKey: "personal-orders-v1")
        hearts.removeAll()
        orders.removeAll()
        UserDefaults.standard.removeObject(forKey: "orders")
        UserDefaults.standard.removeObject(forKey: "hearts")
    }

    func restartDemo() {
        now = Date()
        samples = (try? Stand.examples(sampleData, reference: now)) ?? []
    }

    func simulate(id: String, state: Opening, minutes: Int, sold: Set<String>) {
        guard let i = samples.firstIndex(where: { $0.id == id && $0.isExample }) else { return }
        now = Date()
        samples[i].status = state
        samples[i].updatedAt = now
        samples[i].until = now.addingTimeInterval(Double(minutes) * 60)
        samples[i].unavailable = state == .open ? Array(sold) : []
    }

    func simulatePrice(_ id: String, item: String, value: Int) -> Bool {
        guard let i = samples.firstIndex(where: { $0.isExample && $0.id == id }),
              let j = samples[i].items.firstIndex(where: { $0.id == item }),
              (1...999_999).contains(value) else { return false }
        samples[i].items[j].price = value
        return true
    }

    func simulateHours(_ id: String, day: String, entry: SpecialHours?) -> Bool {
        now = Date()
        guard let i = samples.firstIndex(where: { $0.isExample && $0.id == id }),
              [SpecialHours.date(now),SpecialHours.date(now,offset:1)].contains(day) else { return false }
        var days = samples[i].schedule(at: now).filter { $0.day != day }
        if let entry {
            guard entry.day == day, entry.active(at: now) else { return false }
            days.append(entry)
        }
        samples[i].specialHours = days.sorted { $0.day < $1.day }
        return true
    }

    func go(_ tab: SectionTab) {
        path.removeAll()
        self.tab = tab
        overlay = nil
    }

    func show(_ id: String) { path = [id] }

    func refresh(force: Bool = false) async {
        now = Date()
        #if DEBUG
        if ProcessInfo.processInfo.environment["HOLA_SCENE"] != nil { return }
        #endif
        guard !refreshing && (force || now.timeIntervalSince(refreshTime) > (path.isEmpty ? 55 : 16)) else { return }
        refreshing = true
        defer {
            checked = true
            refreshing = false
            refreshTime = Date()
            now = Date()
            if let url = linkWaiting { linkWaiting = nil; route(url) }
        }
        do {
            guard let url = URL(string: "/rest/v1/stands?select=*&order=id.asc", relativeTo: config.endpoint) else { throw URLError(.badURL) }
            var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 9)
            request.setValue(config.publishableKey, forHTTPHeaderField: "apikey")
            request.setValue("application/json", forHTTPHeaderField: "Accept")
            let (bytes, response) = try await URLSession.shared.data(for: request)
            guard (response as? HTTPURLResponse)?.statusCode == 200 else { throw URLError(.badServerResponse) }
            let rows = try Stand.released(bytes, at: Date())
            if demo != (rows.isEmpty || demoOnly) {
                filter = Picks()
                path.removeAll()
            }
            real = rows
            online = true
        } catch {
            // A network outage must not claim a cart is still open.
            online = false
        }
    }

    func route(_ url: URL) {
        guard url.scheme == "https", url.host == config.site.host, url.port == nil,
              url.path.isEmpty || url.path == "/",
              let q = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems else { return }
        func value(_ name: String) -> String? { q.first { $0.name == name }?.value }
        if let lang = value("lang"), ["en", "es"].contains(lang) { en = lang == "en" }
        if value("owner") == "1" { linkWaiting = nil; overlay = .business; return }
        if value("counter") == "1" { linkWaiting = nil; go(.counter); return }
        if !checked { linkWaiting = url; return }
        go(.nearby)
        filter = Picks()
        demoOnly = value("demo") == "1"
        if let id = value("stand") {
            if let s = item(id), !s.isExample || demoOnly { show(id) }
            else { overlay = .missing }
        } else if value("welcome") == "1" { overlay = .welcome }
        else if value("saved") == "1" { tab = .favorites }
    }
}

struct MarketRoot: View {
    @EnvironmentObject var m: MarketStore
    @Environment(\.scenePhase) private var phase
    @StateObject private var counter = CounterDraft()

    var body: some View {
        NavigationStack(path: $m.path) {
            Group {
                switch m.tab {
                case .nearby: Neighborhood()
                case .counter: CounterPage(draft: counter)
                case .favorites: Favorites(draft: counter)
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(Color.paper.ignoresSafeArea())
            .safeAreaInset(edge: .bottom, spacing: 0) { TabStrip() }
            .toolbar(.hidden, for: .navigationBar)
            .navigationDestination(for: String.self) { id in
                StandPage(standID: id).id(id)
            }
        }
        .sheet(item: $m.overlay) { overlay in
            Group {
                switch overlay {
                case .budget: BudgetSheet()
                case .business: BusinessPortal()
                case .helper: AboutSheet()
                case .welcome: WelcomeSheet()
                case .missing: MissingView(compact: true)
                case .qr(let url, let heading): QRSheet(url: url, heading: heading)
                }
            }
            .presentationDragIndicator(.visible)
            .presentationBackground(Color.paper)
        }
        .onOpenURL { m.route($0) }
        .onContinueUserActivity(NSUserActivityTypeBrowsingWeb) { activity in
            if let url = activity.webpageURL { m.route(url) }
        }
        .task(id: phase) {
            guard phase == .active else { return }
            await m.refresh(force: true)
            while !Task.isCancelled {
                do { try await Task.sleep(for: .seconds(12)) } catch { return }
                await m.refresh()
            }
        }
    }
}
