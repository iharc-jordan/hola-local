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
        Saying(es: "¿Puedo pagar con tarjeta?", en: "Can I pay by card?"),
        Saying(es: "¿Aceptan transferencia?", en: "Can I pay by bank transfer?"),
        Saying(es: "¿Cuánto tiempo tarda?", en: "How long will it take?"),
        Saying(es: "¿A qué hora cierran hoy?", en: "What time do you close today?"),
        Saying(es: "¿Cuándo puedo pasar a recogerlo?", en: "When can I pick it up?"),
        Saying(es: "¿Me lo puede escribir, por favor?", en: "Could you write it down for me?"),
        Saying(es: "¡Muchas gracias, estuvo muy rico!", en: "Thanks so much, it was delicious!")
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
        let id = UUID().uuidString
        let label: String
        var cost: Int
        var count: Int
    }
    @Published var entries = [Entry]()
    @Published var preferences = Set<String>()
    @Published var people = 1
    @Published var name = ""
    @Published var price = ""
    @Published var count = 1
    @Published var tab = 0
    var ticket: Ticket { Ticket(lines: entries.map { OrderLine(id: $0.id, spanish: $0.label, quantity: $0.count, price: $0.cost) }) }
    var notes: [String] { Saying.preferences.filter { preferences.contains($0.id) }.map(\.es) }
    var valid: Bool {
        !name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty &&
        (1...99999).contains(Int(price) ?? 0) && entries.count < 30
    }

    func add() {
        guard valid, let cost = Int(price) else { return }
        entries.append(Entry(label: String(name.trimmingCharacters(in: .whitespacesAndNewlines).prefix(90)),
                             cost: cost, count: count))
        name = ""
        price = ""
        count = 1
    }

    func reset() {
        name = ""; price = ""; count = 1; entries = []; preferences = []; people = 1
    }
}

struct CounterPage: View {
    @EnvironmentObject var m: MarketStore
    @ObservedObject var draft: CounterDraft
    @State private var phrase: Saying?
    @State private var showing = false
    @State private var confirmReset = false
    @FocusState private var focus: Field?
    enum Field { case name, price }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                BrandBar()
                Text(m.t("Al pedir","At the counter")).font(.display(32)).accessibilityAddTraits(.isHeader)
                Text(m.t("Funciona sin internet en cualquier puesto, aunque no esté en Hola Local.",
                         "Works offline at any stand, even one that isn’t listed."))
                    .font(.subheadline).foregroundStyle(Color.slate)
                Picker("Mode", selection: $draft.tab) {
                    Text(m.t("Frases","Phrases")).tag(0)
                    Text(m.t("Armar pedido","Build an order")).tag(1)
                }.pickerStyle(.segmented)
                if draft.tab == 0 { phrases } else { composer }
            }
            .padding(.top, 10).padding(.horizontal, 20).padding(.bottom, 22).contentColumn()
            .foregroundStyle(Color.ink)
        }
        .scrollDismissesKeyboard(.interactively)
        .sheet(item: $phrase) { item in
            VStack(alignment: .leading, spacing: 26) {
                SheetTop(heading: "Hola Local")
                Spacer(minLength: 0)
                Text(item.es).font(.display(37)).foregroundStyle(Color.ink).minimumScaleFactor(0.7)
                    .environment(\.locale, Locale(identifier: "es_MX"))
                if m.en { Text(item.en).font(.title3).foregroundStyle(Color.slate) }
                Spacer(minLength: 0)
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
            ForEach(Saying.basics) { item in
                Button { phrase = item } label: {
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
                            if value == 0 { draft.entries.remove(at: idx) }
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
                    let each = Double(draft.ticket.total) / Double(draft.people)
                    Text("≈ $" + String(format:"%.2f", each) + m.t(" MXN por persona"," MXN each")).font(.headline)
                }
                Button { focus = nil; showing = true } label: {
                    LargeAction(label: m.t("Mostrar en español","Show in Spanish"),symbol:"text.bubble")
                }
            }.padding(16).borderPaper()
        }
        VStack(alignment: .leading, spacing: 11) {
            Text(m.t("Del letrero al pedido","From the sign to your order")).font(.display(22))
            Text(m.t("Copia el nombre en español y el precio por pieza u orden. La tarjeta usa tus palabras tal cual.",
                     "Copy the Spanish name and unit price from the menu. Your text appears exactly as you type it."))
                .font(.footnote).foregroundStyle(Color.slate)
            TextField(m.t("Nombre del platillo","Item name in Spanish"),text: $draft.name)
                .textInputAutocapitalization(.sentences).autocorrectionDisabled().focused($focus, equals: .name)
                .submitLabel(.next).onSubmit { focus = .price }
                .onChange(of: draft.name) { _,new in draft.name = String(new.prefix(90)) }
                .padding(14).borderPaper(14)
            ScrollView(.horizontal) {
                HStack(spacing: 6) {
                    ForEach(["Taco al pastor", "Quesadilla", "Agua de jamaica", "Marquesita", "Torta", "Paleta"], id: \.self) { name in
                        Button { draft.name = name; focus = .price } label: { Tag(title:name) }.buttonStyle(.plain)
                    }
                }
            }.scrollIndicators(.hidden)
            HStack {
                Text("$").font(.headline)
                TextField(m.t("Precio","Unit price"),text: $draft.price)
                    .accessibilityLabel(m.t("Precio unitario en pesos","Unit price in pesos"))
                    .keyboardType(.numberPad).focused($focus, equals: .price)
                    .onChange(of: draft.price) { _,new in draft.price = String(new.filter { $0.isASCII && $0.isNumber }.prefix(5)) }
                Text("MXN").font(.footnote.bold())
            }.padding(14).borderPaper(14)
            HStack {
                Text(m.t("Cantidad","Quantity")).font(.headline)
                Spacer()
                StepperPill(name: m.t("cantidad","quantity"), value: $draft.count, minimum: 1, always: true)
            }
            Button { focus = nil; draft.add() } label: {
                LargeAction(label: m.t("Agregar al pedido","Add to order"),symbol:"plus", tint: .mango)
            }.disabled(!draft.valid).opacity(draft.valid ? 1 : 0.52)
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
                }.buttonStyle(.plain)
            }
            Button { confirmReset = true } label: {
                Label(m.t("Vaciar pedido","Clear order"),systemImage:"trash").foregroundStyle(Color.orangeInk).frame(minHeight: 44)
            }
        }
    }
}
