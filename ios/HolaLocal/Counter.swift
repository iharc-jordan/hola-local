import SwiftUI

struct Saying: Identifiable, Equatable {
    var id: String { es }
    let es: String
    let en: String

    static let basics = [
        Saying(es: "¿Qué les queda?", en: "What do you still have?"),
        Saying(es: "¿Cuánto cuesta la orden?", en: "How much is one order?"),
        Saying(es: "¿Cuántos vienen en la orden?", en: "How many come in an order?"),
        Saying(es: "¿Me alcanza para dos personas?", en: "Is that enough for two people?"),
        Saying(es: "Para llevar, por favor.", en: "To go, please."),
        Saying(es: "¿Tienen cambio de doscientos?", en: "Do you have change for a 200-peso bill?"),
        Saying(es: "¿Puedo pagar con tarjeta?", en: "Can I pay by card?"),
        Saying(es: "¿Aceptan transferencia?", en: "Can I pay by bank transfer?"),
        Saying(es: "¿Cuánto tiempo tarda?", en: "How long will it take?"),
        Saying(es: "¿A qué hora cierran hoy?", en: "What time do you close today?"),
        Saying(es: "¿Cuándo puedo pasar a recogerlo?", en: "When can I pick it up?"),
        Saying(es: "¿Me lo puede escribir, por favor?", en: "Could you write it down for me?"),
        Saying(es: "¡Muchas gracias, estuvo muy rico!", en: "Thanks so much, it was delicious!")
    ]

    static let popular = [
        Saying(es: "Taco al pastor", en: "Al pastor pork taco"),
        Saying(es: "Quesadilla", en: "Quesadilla"),
        Saying(es: "Agua de jamaica", en: "Hibiscus drink"),
        Saying(es: "Marquesita", en: "Crispy rolled crepe"),
        Saying(es: "Torta", en: "Mexican sandwich"),
        Saying(es: "Paleta", en: "Ice pop"),
        Saying(es: "Agua natural", en: "Still water"),
        Saying(es: "Elote", en: "Corn on the cob")
    ]

    static let preferences = [
        Saying(es: "Sin cebolla, por favor.", en: "No onions, please."),
        Saying(es: "Sin cilantro, por favor.", en: "No cilantro, please."),
        Saying(es: "Con la salsa aparte, por favor.", en: "Salsa on the side, please."),
        Saying(es: "Sin picante, por favor.", en: "No spice, please.")
    ]
}

@MainActor
final class CounterDraft: ObservableObject {
    struct Entry: Identifiable {
        var id = UUID().uuidString
        let label: String
        var cost: Int
        var count: Int
    }
    @Published var entries = [Entry]()
    @Published var preferences = Set<String>()
    @Published var people = 1
    @Published var name = ""
    @Published var price = ""
    @Published var cash = ""
    @Published var count = 1
    @Published var tab = 0
    @Published var origin: UUID?
    var hasChanges: Bool { !entries.isEmpty || !name.isEmpty || !price.isEmpty || !cash.isEmpty || count != 1 }
    var ticket: Ticket { Ticket(lines: entries.map { OrderLine(id: $0.id, spanish: $0.label, quantity: $0.count, price: $0.cost) }) }
    var notes: [String] { Saying.preferences.filter { preferences.contains($0.id) }.map(\.es) }
    var valid: Bool {
        CounterOrder.validName(name, limit: 90) &&
        WholePesos.parse(price) != nil && entries.count < 30 && (1...24).contains(count)
    }

    func add() {
        guard valid, let cost = WholePesos.parse(price) else { return }
        entries.append(Entry(label: String(name.trimmingCharacters(in: .whitespacesAndNewlines).prefix(90)),
                             cost: cost, count: count))
        name = ""
        price = ""
        count = 1
    }

    func start(_ ticket: Ticket, from order: CounterOrder) {
        reset()
        origin = order.id
        entries = ticket.lines.map { Entry(id: $0.id, label: $0.spanish, cost: $0.price, count: $0.quantity) }
        preferences = Set(order.requests).intersection(Saying.preferences.map(\.id))
        tab = 1
    }

    func reset() {
        origin = nil
        name = ""; price = ""; cash = ""; count = 1; entries = []; preferences = []; people = 1
    }
}

struct CounterPage: View {
    @EnvironmentObject var m: MarketStore
    @ObservedObject var draft: CounterDraft
    @State private var phrase: Saying?
    @State private var showing = false
    @State private var copied = false
    @State private var confirmReset = false
    @FocusState private var focus: Field?
    enum Field { case name, price, cash }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                BrandBar()
                HStack {
                    Text(m.t("Al pedir","At the counter")).font(.display(32)).accessibilityAddTraits(.isHeader)
                    Spacer()
                    ShareLink(item: m.config.link(english: m.en, counter: true)) {
                        Pebble(symbol: "square.and.arrow.up")
                    }
                    .accessibilityLabel(m.t("Compartir la herramienta sin tus datos","Share the tool without your order"))
                }
                Text(m.t("Funciona sin internet en cualquier puesto, aunque no esté en Hola Local.",
                         "Works offline at any stand, even one that isn’t listed."))
                    .font(.subheadline).foregroundStyle(Color.slate)
                Picker(m.t("Modo","Mode"), selection: $draft.tab) {
                    Text(m.t("Frases","Phrases")).tag(0)
                    Text(m.t("Armar pedido","Build an order")).tag(1)
                }.pickerStyle(.segmented)
                if draft.tab == 0 { phrases } else { composer }
            }
            .padding(.top, 10).padding(.horizontal, 20).padding(.bottom, 22).contentColumn()
            .foregroundStyle(Color.ink)
        }
        .scrollDismissesKeyboard(.interactively)
        .toolbar {
            ToolbarItemGroup(placement: .keyboard) {
                Spacer()
                Button(m.t("Listo","Done")) { focus = nil }
            }
        }
        .sheet(item: $phrase) { item in
            VStack(alignment: .leading, spacing: 26) {
                SheetTop(heading: "Hola Local")
                Spacer(minLength: 0)
                Text(item.es).font(.display(37)).foregroundStyle(Color.ink).minimumScaleFactor(0.7)
                    .environment(\.locale, Locale(identifier: "es_MX"))
                if m.en { Text(item.en).font(.title3).foregroundStyle(Color.slate) }
                Spacer(minLength: 0)
                Button {
                    UIPasteboard.general.string = item.es
                    copied = true
                } label: {
                    Label(copied ? m.t("Copiado","Copied") : m.t("Copiar frase","Copy phrase"),
                          systemImage:copied ? "checkmark" : "doc.on.doc")
                        .frame(maxWidth:.infinity,minHeight:44)
                }
                Button { phrase = nil } label: { LargeAction(label: m.t("Listo","Done")) }
            }.padding(24).presentationBackground(Color.paper)
        }
        .sheet(isPresented: $showing) {
            ShowTicket(ticket: draft.ticket, stand: nil, notes: draft.notes)
                .presentationBackground(Color.paper).presentationDragIndicator(.visible)
        }
        .confirmationDialog(m.t("¿Borrar este pedido?","Clear this order?"), isPresented: $confirmReset, titleVisibility: .visible) {
            Button(m.t("Borrar","Clear"), role: .destructive) { draft.reset() }
            Button(m.t("Cancelar","Cancel"), role: .cancel) {}
        }
    }

    var phrases: some View {
        VStack(alignment: .leading, spacing: 10) {
            Label(m.t("Toca una frase para mostrarla en grande.","Tap a phrase to show it in large Spanish text."),
                  systemImage: "textformat.size").font(.footnote.bold()).foregroundStyle(Color.lagoon)
            ForEach(Saying.basics + Saying.preferences) { item in
                Button { copied = false; phrase = item } label: {
                    HStack(spacing: 12) {
                        VStack(alignment: .leading, spacing: 5) {
                            Text(item.es).font(.headline).foregroundStyle(Color.ink)
                            if m.en { Text(item.en).font(.subheadline).foregroundStyle(Color.slate) }
                        }.fixedSize(horizontal: false, vertical: true)
                        Spacer()
                        Image(systemName: "arrow.up.left.and.arrow.down.right").font(.subheadline)
                    }.padding(16).borderPaper(16).multilineTextAlignment(.leading)
                }.buttonStyle(.plain)
            }
        }
    }

    @ViewBuilder var composer: some View {
        if draft.entries.isEmpty && !m.usuals.isEmpty {
            Button { focus = nil; m.go(.favorites) } label: {
                Label(m.t("Ver mis pedidos guardados","My saved orders"), systemImage: "bookmark")
                    .font(.headline).frame(minHeight: 44)
            }
        }
        if !draft.entries.isEmpty {
            VStack(alignment: .leading, spacing: 13) {
                ForEach(draft.entries) { row in
                    HStack {
                        VStack(alignment: .leading) {
                            Text(row.label).font(.headline)
                            Text("$\(row.cost) × \(row.count) = $\(row.cost * row.count)").font(.footnote)
                        }
                        Spacer()
                        StepperPill(name: row.label, value: Binding(get: { row.count }, set: { value in
                            guard let idx = draft.entries.firstIndex(where: { $0.id == row.id }) else { return }
                            if value == 0 {
                                draft.entries.remove(at: idx)
                                if draft.entries.isEmpty {
                                    draft.cash = ""; draft.people = 1; draft.preferences.removeAll()
                                    draft.origin = nil
                                }
                            }
                            else { draft.entries[idx].count = value }
                        }), always: true)
                    }
                }
                Divider()
                Text("$\(draft.ticket.total) MXN").font(.display(31))
                HStack {
                    Text(m.t("Dividir entre","Split between")).font(.callout)
                    Spacer()
                    StepperPill(name: m.t("personas","people"), value: $draft.people, minimum: 1, maximum: 12, always: true)
                }
                if draft.people > 1 {
                    let base = draft.ticket.total / draft.people
                    let extra = draft.ticket.total % draft.people
                    Text(extra == 0 ? m.t("$\(base) MXN por persona","$\(base) MXN each") :
                         "\(draft.people-extra) × $\(base) + \(extra) × $\(base+1) MXN")
                        .font(.headline)
                }
                HStack {
                    Text(m.t("Pago en efectivo","Cash in hand")).font(.callout)
                    Spacer()
                    TextField(m.t("Opcional","Optional"), text: $draft.cash)
                        .keyboardType(.numberPad).focused($focus, equals: .cash)
                        .multilineTextAlignment(.trailing).frame(maxWidth: 140)
                        .padding(10).background(Color.paper, in: RoundedRectangle(cornerRadius: 12))
                        .accessibilityLabel(m.t("Efectivo en pesos","Cash in pesos"))
                        .accessibilityIdentifier("cash-on-hand")
                }
                if let cash = WholePesos.parse(draft.cash, upTo: 99_999_999) {
                    let change = cash - draft.ticket.total
                    Text(change < 0 ? m.t("Faltan $\(-change) MXN","$\(-change) MXN short") :
                         m.t("Cambio de $\(change) MXN","$\(change) MXN change"))
                        .font(.headline).foregroundStyle(change < 0 ? Color.orangeInk : Color.lagoon)
                } else if !draft.cash.isEmpty {
                    Text(m.t("Usa pesos enteros, sin signos ni comas.","Enter whole pesos without signs or commas."))
                        .font(.footnote).foregroundStyle(Color.orangeInk)
                }
                Button { focus = nil; showing = true } label: {
                    LargeAction(label: m.t("Mostrar en español","Show in Spanish"),symbol:"text.bubble")
                }.accessibilityIdentifier("manual-card")
                SavePrivateOrder(draft: draft)
            }.padding(16).borderPaper()
        }
        VStack(alignment: .leading, spacing: 11) {
            Text(m.t("Del letrero al pedido","From the sign to your order")).font(.display(22))
            Text(m.t("Elige un platillo o copia el nombre en español y el precio por pieza u orden. Tu texto se muestra tal cual.",
                     "Pick an item or copy the Spanish name and price per order or piece. Custom names appear as typed."))
                .font(.footnote).foregroundStyle(Color.slate)
            TextField(m.t("Nombre del platillo","Item name in Spanish"),text: $draft.name)
                .textInputAutocapitalization(.sentences).autocorrectionDisabled().focused($focus, equals: .name)
                .submitLabel(.next).onSubmit { focus = .price }
                .onChange(of: draft.name) { _,new in draft.name = String(new.prefix(90)) }
                .padding(14).borderPaper(14)
            ScrollView(.horizontal) {
                HStack(spacing: 6) {
                    ForEach(Saying.popular) { dish in
                        Button { draft.name = dish.es; focus = .price } label: {
                            Tag(title:m.en ? dish.en : dish.es, selected:draft.name == dish.es)
                        }.buttonStyle(.plain).accessibilityIdentifier("quick-" + dish.es)
                    }
                }
            }.scrollIndicators(.hidden)
            HStack {
                Text("$").font(.headline)
                TextField(m.t("Precio","Unit price"),text: $draft.price)
                    .accessibilityLabel(m.t("Precio unitario en pesos","Unit price in pesos"))
                    .keyboardType(.numberPad).focused($focus, equals: .price)
                    .accessibilityIdentifier("unit-price")
                Text("MXN").font(.footnote.bold())
            }.padding(14).borderPaper(14)
            if !draft.price.isEmpty && WholePesos.parse(draft.price) == nil {
                Text(m.t("Escribe de 1 a 99999 pesos, sin centavos.", "Enter 1 to 99999 whole pesos."))
                    .font(.footnote).foregroundStyle(Color.orangeInk)
            }
            HStack {
                Text(m.t("Cantidad","Quantity")).font(.headline)
                Spacer()
                StepperPill(name: m.t("cantidad","quantity"), value: $draft.count, minimum: 1, always: true)
            }
            Button { focus = nil; draft.add() } label: {
                LargeAction(label: m.t("Agregar al pedido","Add to order"),symbol:"plus", tint: .mango)
            }.disabled(!draft.valid).opacity(draft.valid ? 1 : 0.52)
                .accessibilityIdentifier("add-custom")
            if draft.entries.count >= 30 {
                Text(m.t("Máximo de 30 artículos por pedido.","Up to 30 lines per order."))
                    .font(.footnote).foregroundStyle(Color.orangeInk)
            }
        }
        if !draft.entries.isEmpty {
            Text(m.t("Para todo el pedido","For the whole order")).font(.headline)
            ForEach(Saying.preferences) { note in
                Button {
                    if !draft.preferences.insert(note.id).inserted { draft.preferences.remove(note.id) }
                } label: {
                    HStack {
                        Image(systemName: draft.preferences.contains(note.id) ? "checkmark.circle.fill" : "circle")
                        Text(m.en ? note.en : note.es)
                        Spacer()
                    }.frame(minHeight: 44).contentShape(Rectangle())
                }.buttonStyle(.plain).accessibilityAddTraits(draft.preferences.contains(note.id) ? [.isSelected] : [])
            }
            Button { confirmReset = true } label: {
                Label(m.t("Vaciar pedido","Clear order"),systemImage:"trash").foregroundStyle(Color.orangeInk).frame(minHeight: 44)
            }
        }
    }
}
