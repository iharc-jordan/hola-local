import SwiftUI

struct Neighborhood: View {
    @EnvironmentObject var m: MarketStore
    @State private var searching = false
    @FocusState private var focused: Bool

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                BrandBar().padding(.horizontal, 19)
                header.padding(.horizontal, 20)
                if searching || !m.filter.query.isEmpty { search.padding(.horizontal, 20) }
                chips
                if !m.checked && !m.demoOnly {
                    ProgressView(m.t("Buscando negocios…","Checking local listings…"))
                        .frame(maxWidth: .infinity).padding(.vertical, 40)
                    Button { m.go(.counter) } label: {
                        LargeAction(label: m.t("Pedir en persona","Order in person"), symbol: "text.bubble")
                    }.padding(.horizontal, 20)
                } else {
                    feed
                }
            }
            .padding(.vertical, 10).padding(.bottom, 18)
            .contentColumn()
        }
        .background(Color.paper)
        .scrollDismissesKeyboard(.interactively)
        .refreshable { await m.refresh(force: true) }
    }

    var header: some View {
        VStack(alignment: .leading, spacing: 9) {
            HStack(alignment: .center) {
                VStack(alignment: .leading, spacing: 3) {
                    Label("PLAYA DEL CARMEN", systemImage: "mappin.and.ellipse")
                        .font(.caption.weight(.bold)).tracking(1.25).foregroundStyle(Color.lagoon)
                    Text("Selvanova").font(.display(40)).foregroundStyle(Color.ink)
                        .lineLimit(1).minimumScaleFactor(0.72).accessibilityAddTraits(.isHeader)
                }
                Spacer()
                Button {
                    if searching || !m.filter.query.isEmpty {
                        searching = false
                        m.filter.query = ""
                        focused = false
                    } else { searching = true }
                } label: {
                    Pebble(symbol: searching || !m.filter.query.isEmpty ? "xmark" : "magnifyingglass")
                        .overlay(Circle().stroke(Color.edge))
                }.accessibilityLabel(m.t("Buscar en los dos idiomas","Search both languages"))
                    .accessibilityIdentifier("search-toggle")
            }
            if m.checked || m.demoOnly { SampleNotice() }
        }
    }

    var search: some View {
        HStack {
            Image(systemName: "magnifyingglass")
            TextField(m.t("Tacos, paletas, lavandería…","Tacos, ice pops, laundry…"), text: $m.filter.query)
                .autocorrectionDisabled().focused($focused).submitLabel(.search)
                .accessibilityIdentifier("neighborhood-query")
                .onChange(of: m.filter.query) { _, value in
                    if value.count > 100 { m.filter.query = String(value.prefix(100)) }
                }
                .onAppear { focused = true }
            if !m.filter.query.isEmpty {
                Button { m.filter.query = "" } label: { Image(systemName: "xmark.circle.fill") }
                    .accessibilityLabel(m.t("Borrar búsqueda","Clear search"))
            }
        }
        .padding(14).borderPaper(14).foregroundStyle(Color.ink)
    }

    var chips: some View {
        ScrollView(.horizontal) {
            HStack(spacing: 8) {
                Button { m.overlay = .budget } label: {
                    Tag(title: m.filter.budget.map { "\($0.people) · $\($0.pesos)" } ?? m.t("2 por $200","2 for $200"),
                        icon: "person.2.fill", selected: m.filter.budget != nil, accent: true)
                }
                .accessibilityIdentifier("budget")
                if m.filter.filtering {
                    Button { clear() } label: {
                        Tag(title: m.t("Limpiar","Reset"), icon: "xmark")
                    }
                }
                Button { m.filter.openOnly.toggle() } label: {
                    Tag(title: m.t("Abiertos","Open now"), icon: "clock", selected: m.filter.openOnly)
                }
                kind("food", m.t("Comida","Food"))
                kind("treat", m.t("Postres","Treats"))
                kind("laundry", m.t("Servicios","Services"))
                Button { m.filter.cash.toggle() } label: {
                    Tag(title: m.t("Efectivo","Cash"), icon: "banknote", selected: m.filter.cash)
                }
            }
            .buttonStyle(.plain).padding(.horizontal, 20)
        }.scrollIndicators(.hidden)
    }

    func kind(_ key: String, _ text: String) -> some View {
        Button {
            m.filter.kind = m.filter.kind == key ? "" : key
            if key != "food" { m.filter.budget = nil }
        } label: { Tag(title: text, selected: m.filter.kind == key) }
    }

    func clear() {
        m.filter = Picks()
        searching = false
    }

    var feed: some View {
        let results = m.visible
        return VStack(alignment: .leading, spacing: 16) {
            if let budget = m.filter.budget {
                Text(m.t("Una orden por persona · hasta $\(budget.pesos) MXN en total",
                         "One meal each · up to $\(budget.pesos) MXN total"))
                    .font(.subheadline.weight(.semibold)).foregroundStyle(Color.slate)
            }
            if let first = results.first {
                LeadCard(stand: first, picks: m.filter)
                if results.count > 1 {
                    Text(m.filter.filtering ? m.t("Más opciones","Other matches") : m.t("En el barrio","Around the neighborhood"))
                        .font(.display(24)).foregroundStyle(Color.ink)
                        .padding(.top, 5)
                    ForEach(results.dropFirst()) { stand in
                        RowCard(stand: stand, picks: m.filter)
                    }
                }
            } else {
                VStack(alignment: .leading, spacing: 13) {
                    Image(systemName: "magnifyingglass").font(.title2)
                    Text(m.t("Sin coincidencias","No matches")).font(.display(25))
                    Text(m.t("Prueba con otro platillo o cambia tu presupuesto.",
                             "Try another dish or adjust your budget.")).foregroundStyle(Color.slate)
                    Button { clear() } label: { LargeAction(label: m.t("Ver todo","Show all")) }
                }.padding(20).borderPaper().foregroundStyle(Color.ink)
            }
            Button { m.overlay = .welcome } label: {
                HStack(spacing: 12) {
                    Image(systemName: "house.and.flag").font(.title2)
                    VStack(alignment: .leading, spacing: 4) {
                        Text(m.t("Tu primera noche","First night here?")).font(.display(21))
                        Text(m.t("Una guía para compartir al llegar.","A welcome guide to share on arrival.")).font(.footnote)
                    }
                    Spacer()
                    Image(systemName: "chevron.right").font(.subheadline.bold())
                }.foregroundStyle(Color.ink).padding(18)
                    .background(Color.mango, in: RoundedRectangle(cornerRadius: 20))
            }.buttonStyle(.plain)
            .accessibilityIdentifier("welcome")
            HStack {
                Button(m.t("Cómo funciona","How it works")) { m.overlay = .helper }
                Spacer()
                Button { Task { await m.refresh(force: true) } } label: {
                    Label(m.t("Actualizar","Refresh"), systemImage: "arrow.clockwise")
                }.disabled(m.refreshing)
            }.font(.footnote.weight(.semibold)).frame(minHeight: 44)
        }.padding(.horizontal, 20)
    }
}

struct LeadCard: View {
    @EnvironmentObject var m: MarketStore
    let stand: Stand
    let picks: Picks
    var body: some View {
        ZStack(alignment: .topTrailing) {
            Button { m.show(stand.id) } label: {
                VStack(alignment: .leading, spacing: 0) {
                    Artwork(name: stand.art)
                        .aspectRatio(1.68, contentMode: .fit)
                        .overlay(alignment: .bottomLeading) {
                            StatusBadge(stand: stand).padding(13)
                        }
                    VStack(alignment: .leading, spacing: 7) {
                        HStack(alignment: .firstTextBaseline) {
                            Text(stand.name).font(.display(26)).fixedSize(horizontal: false, vertical: true)
                            Spacer(minLength: 3)
                            Image(systemName: "arrow.up.right").font(.headline.weight(.semibold))
                        }.foregroundStyle(Color.ink)
                        PriceLine(stand: stand, picks: picks, compact: false)
                    }.padding(17)
                }
                .background(Color.cream)
                .clipShape(RoundedRectangle(cornerRadius: 24, style: .continuous))
                .overlay(RoundedRectangle(cornerRadius: 24, style: .continuous).stroke(Color.ink.opacity(0.105)))
                .contentShape(Rectangle())
            }.buttonStyle(.plain)
            .accessibilityIdentifier("stand-" + stand.id)
            ItemHeart(stand: stand).padding(12)
        }
    }
}

struct RowCard: View {
    @EnvironmentObject var m: MarketStore
    let stand: Stand
    var picks = Picks()
    @Environment(\.dynamicTypeSize) private var size
    var body: some View {
        Button { m.show(stand.id) } label: {
            HStack(spacing: 13) {
                if !size.isAccessibilitySize {
                    Artwork(name: stand.art)
                        .frame(width: 95, height: 98)
                        .clipShape(RoundedRectangle(cornerRadius: 17))
                }
                VStack(alignment: .leading, spacing: 5) {
                    StatusBadge(stand: stand, small: true)
                    Text(stand.name).font(.display(20)).foregroundStyle(Color.ink)
                        .fixedSize(horizontal: false, vertical: true)
                    PriceLine(stand: stand, picks: picks, compact: true)
                }
                Spacer(minLength: 0)
                Image(systemName: "chevron.right").font(.footnote.bold()).foregroundStyle(Color.slate)
            }.contentShape(Rectangle()).multilineTextAlignment(.leading)
        }.buttonStyle(.plain)
    }
}

struct PriceLine: View {
    @EnvironmentObject var m: MarketStore
    let stand: Stand
    let picks: Picks
    let compact: Bool
    var body: some View {
        let item = stand.displayItem(search: picks.query, at: m.now, online: m.online, forCard: picks.budget == nil)
        if let item {
            let count = picks.budget?.people ?? 1
            let info = (count > 1 ? "\(count) × " : "") + item.name.text(m.en)
            let price = stand.serves(item, at:m.now, online:m.online) ?
                "$\(count * item.price) MXN" : m.t("Agotado","Sold out")
            if compact {
                Text(info + " · " + price).font(.footnote).foregroundStyle(Color.slate)
                    .fixedSize(horizontal: false, vertical: true)
            } else {
                ViewThatFits(in: .horizontal) {
                    HStack(alignment: .firstTextBaseline) {
                        Text(info).fixedSize()
                        Spacer(minLength: 6)
                        Text(price).fontWeight(.bold).foregroundStyle(Color.lagoon).fixedSize()
                    }
                    VStack(alignment: .leading, spacing: 3) {
                        Text(info)
                        Text(price).fontWeight(.bold).foregroundStyle(Color.lagoon)
                    }
                }.font(.subheadline).foregroundStyle(Color.slate).multilineTextAlignment(.leading)
            }
        } else {
            Text(stand.tagline.text(m.en)).font(.subheadline).foregroundStyle(Color.slate)
        }
    }
}

struct BudgetSheet: View {
    @EnvironmentObject var m: MarketStore
    @Environment(\.dismiss) private var dismiss
    @State private var people = 2
    @State private var total = "200"
    private var limit: Int { WholePesos.parse(total) ?? 0 }
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                SheetTop(heading: m.t("¿Para cuántos?","How many people?"))
                Text(m.t("Calcula una comida por persona. Las bebidas y los extras se suman aparte.",
                         "Plan one meal per person. Drinks and extras cost more."))
                    .font(.subheadline).foregroundStyle(Color.slate)
                HStack {
                    Text(m.t("Personas","People")).font(.headline)
                    Spacer()
                    StepperPill(name: m.t("personas","people"), value: $people, minimum: 1, maximum: 12, always: true)
                }
                VStack(alignment: .leading, spacing: 8) {
                    Text(m.t("Presupuesto total","Total budget")).font(.headline)
                    HStack {
                        Text("$")
                        TextField("200", text: $total)
                            .keyboardType(.numberPad)
                            .accessibilityLabel(m.t("Total en pesos","Total in pesos"))
                        Text("MXN").font(.subheadline.bold()).foregroundStyle(Color.slate)
                    }
                    .font(.title.bold()).padding(16).borderPaper(14)
                    if limit == 0 {
                        Text(m.t("Escribe de 1 a 99999 pesos, sin centavos.", "Enter 1 to 99999 whole pesos."))
                            .font(.footnote).foregroundStyle(Color.orangeInk)
                    }
                }
                HStack(spacing: 10) {
                    ForEach([150, 200, 300], id: \.self) { value in
                        Button { total = String(value) } label: { Tag(title: "$\(value)", selected: limit == value) }
                    }
                }.buttonStyle(.plain)
                if !m.filter.query.isEmpty {
                    Text(m.t("Búsqueda", "Search") + " · " + m.filter.query).font(.footnote).foregroundStyle(Color.slate)
                }
                let matches = Picks(query: m.filter.query, openOnly: m.filter.openOnly, cash: m.filter.cash,
                                    budget: Budget(people: people, pesos: limit))
                    .results(in: m.list, at: m.now, online: m.online).count
                Text(m.t("Opciones que caben en tu presupuesto", "Options within budget") + " · \(matches)")
                    .font(.footnote.bold()).foregroundStyle(Color.lagoon)
                Button {
                    m.filter.kind = "food"
                    m.filter.budget = Budget(people: people, pesos: limit)
                    dismiss()
                } label: { LargeAction(label: m.t("Ver opciones","Show matches"), symbol: "fork.knife") }
                    .disabled(limit <= 0).opacity(limit > 0 ? 1 : 0.45)
                .accessibilityIdentifier("apply-budget")
                if m.filter.budget != nil {
                    Button(m.t("Quitar presupuesto","Remove budget")) { m.filter.budget = nil; dismiss() }
                        .frame(maxWidth: .infinity, minHeight: 44)
                }
            }.padding(22).contentColumn().foregroundStyle(Color.ink)
        }.scrollDismissesKeyboard(.immediately)
    }
}

struct Favorites: View {
    @EnvironmentObject var m: MarketStore
    @ObservedObject var draft: CounterDraft
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 17) {
                BrandBar()
                Text(m.t("Guardados","Saved")).font(.display(37))
                if !m.usuals.isEmpty {
                    PrivateOrders(draft: draft)
                    Divider()
                }
                if !m.saved.isEmpty || m.usuals.isEmpty { SampleNotice() }
                if m.saved.isEmpty && m.usuals.isEmpty {
                    Artwork(name: "stand").aspectRatio(1.7, contentMode: .fit)
                        .clipShape(RoundedRectangle(cornerRadius: 24))
                    Text(m.t("Para la próxima","For next time")).font(.display(25))
                    Text(m.t("Toca el corazón en un negocio o guarda tu pedido en Al pedir. Solo se guarda en este teléfono.",
                             "Tap a heart or save an order at the counter. Your picks stay on this phone."))
                        .foregroundStyle(Color.slate)
                    Button { draft.tab = 1; m.go(.counter) } label: {
                        LargeAction(label: m.t("Armar pedido","Build an order"),symbol:"text.bubble")
                    }
                    Button { m.go(.nearby) } label: { LargeAction(label: m.t("Ver el barrio","Explore the neighborhood"), tint: .mango) }
                }
                ForEach(m.saved) { stand in
                    RowCard(stand: stand)
                    HStack(spacing: 12) {
                        ItemHeart(stand: stand)
                        if let order = m.orders[stand.id] {
                            let count = order.amounts.values.reduce(0, +)
                            Button { m.show(stand.id) } label: {
                                Label(m.t("Mi pedido · \(count)", "My order · \(count)"), systemImage: "arrow.clockwise")
                            }.font(.footnote.bold())
                            Spacer()
                            Button { m.forget(stand.id) } label: { Pebble(symbol: "trash", ink: .orangeInk) }
                                .accessibilityLabel(m.t("Borrar pedido guardado", "Forget saved order"))
                        }
                    }
                    Divider()
                }
            }.padding(.horizontal, 20).padding(.top, 10).padding(.bottom, 22)
                .contentColumn().foregroundStyle(Color.ink)
        }.refreshable { await m.refresh(force: true) }
    }
}
