import SwiftUI

// Only a draft. The live banner is always drawn from the last server response.
struct OwnerDeskShift {
    static let durations = [30, 60, 120, 180, 240]
    var version: String
    var status: Opening?
    var minutes = 120
    var sold = Set<String>()

    init(stand: Stand, version: String, now: Date) {
        self.version = version
        let current = stand.liveStatus(at: now, online: true)
        guard current != .unknown, current != .scheduledClosed else { return }
        status = current
        if current == .open { sold = Set(stand.unavailable) }
        if current == .soldOut { sold = Set(stand.items.map(\.id)) }
        if let start = stand.updatedAt, let end = stand.until {
            let n = Int((end.timeIntervalSince(start) / 60).rounded())
            if Self.durations.contains(n) { minutes = n }
        }
    }

    mutating func choose(_ choice: Opening, stand: Stand) {
        status = choice
        if choice == .soldOut { sold = Set(stand.items.map(\.id)) }
        if choice == .open && stand.items.allSatisfy({ sold.contains($0.id) }) {
            sold.removeAll()
        }
    }

    func effective(_ stand: Stand) -> Opening? {
        if status == .open && !stand.items.isEmpty && stand.items.allSatisfy({ sold.contains($0.id) }) {
            return .soldOut
        }
        return status
    }

    func request(for stand: Stand) -> [String: Any]? {
        guard let state = effective(stand), [Opening.open, .closed, .rain, .soldOut].contains(state),
              Self.durations.contains(minutes) else { return nil }
        let ids = state == .open ? stand.items.map(\.id).filter { sold.contains($0) } : []
        return ["action": "status", "status": state.rawValue, "minutes": minutes, "unavailable": ids]
    }

    static func duration(_ n: Int) -> String { n == 30 ? "30 min" : "\(n / 60) h" }

    static func label(_ state: Opening, stand: Stand, english: Bool) -> String {
        if state == .soldOut {
            if stand.laundry { return english ? "Fully booked" : "Sin cupo" }
            return english ? "Sold out" : "Todo agotado"
        }
        return state.label(english)
    }

    func summary(_ stand: Stand, english: Bool) -> String {
        let state = effective(stand)
        let label = state.map { Self.label($0, stand: stand, english: english) } ??
            (english ? "Choose status" : "Elige el estado")
        return (english ? "Save · " : "Guardar · ") + label + " · " + Self.duration(minutes)
    }
}

struct OwnerDeskStatus: View {
    let stand: Stand
    let shift: OwnerDeskShift
    let now: Date
    let expires: Date?
    let english, dirty, practice: Bool
    let change: (OwnerDeskShift) -> Void
    let reset: () -> Void
    let publish: (OwnerDeskShift) -> Void
    @Environment(\.dynamicTypeSize) private var size

    private func t(_ es: String, _ en: String) -> String { english ? en : es }
    private var live: Opening { stand.state(at: now, online: true) }

    private func until(_ end: Date) -> String {
        let tomorrow = SpecialHours.date(end) > SpecialHours.date(now)
        return Regional.string(end, en: english, clock: true) + (tomorrow ? t(" mañana", " tomorrow") : "")
    }

    private var liveDescription: String {
        if live == .scheduledClosed { return t("Rige el horario especial.", "Special hours apply.") }
        guard live != .unknown, let end = stand.until else {
            return t("Tu horario habitual sigue visible.", "Your regular hours are still visible.")
        }
        var info = t("Hasta las ", "Until ") + until(end)
        if live == .open && !stand.unavailable.isEmpty {
            let count = stand.unavailable.count
            let unit = stand.laundry ? t(" sin cupo", " booked") : t(count == 1 ? " agotado" : " agotados", " sold out")
            info += " · \(count)" + unit
        }
        return info
    }

    private var current: some View {
        let title = live == .unknown ? t("Sin aviso en vivo", "No live update") :
            OwnerDeskShift.label(live, stand: stand, english: english)
        return HStack(spacing: 14) {
            VStack(alignment: .leading, spacing: 5) {
                Text(practice ? t("VISTA DE PRUEBA", "PRACTICE VIEW") : t("EN TU FICHA", "ON YOUR LISTING"))
                    .font(.caption.bold()).tracking(1.2).foregroundStyle(Color.mango)
                Label(title, systemImage: live.symbol)
                    .font(.display(26)).fixedSize(horizontal: false, vertical: true)
                    .accessibilityIdentifier("owner-live")
                Text(liveDescription).font(.subheadline.weight(.medium))
                    .fixedSize(horizontal: false, vertical: true)
            }.frame(maxWidth: .infinity, alignment: .leading)
            if !size.isAccessibilitySize {
                Artwork(name: stand.art).frame(width: 80, height: 80)
                    .clipShape(RoundedRectangle(cornerRadius: 17))
            }
        }
        .padding(17).foregroundStyle(Color.cream)
        .background(live == .open ? Color.lagoon : Color.ink)
    }

    private func stateButton(_ state: Opening) -> some View {
        let selected = shift.effective(stand) == state
        return Button {
            var next = shift
            next.choose(state, stand: stand)
            change(next)
        } label: {
            Label(OwnerDeskShift.label(state, stand: stand, english: english), systemImage: state.symbol)
                .font(.subheadline.weight(.semibold)).multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
                .padding(.horizontal, 5).padding(.vertical, 9)
                .frame(maxWidth: .infinity, minHeight: 52)
                .foregroundStyle(selected ? Color.cream : Color.ink)
                .background(selected ? Color.lagoon : Color.paper, in: RoundedRectangle(cornerRadius: 14))
                .contentShape(Rectangle())
        }
        .accessibilityAddTraits(selected ? [.isSelected] : [])
        .accessibilityIdentifier("owner-status-" + state.rawValue)
    }

    private var durations: some View {
        let columns = size.isAccessibilitySize ? [GridItem(.adaptive(minimum: 105), spacing: 5)] :
            Array(repeating: GridItem(.flexible(minimum: 0), spacing: 4), count: 5)
        return LazyVGrid(columns: columns, spacing: 6) {
            ForEach(OwnerDeskShift.durations, id: \.self) { n in
                let selected = shift.minutes == n
                Button {
                    var next = shift
                    next.minutes = n
                    change(next)
                } label: {
                    Text(OwnerDeskShift.duration(n))
                        .font(.footnote.bold()).minimumScaleFactor(0.8)
                        .padding(.horizontal, 1).frame(maxWidth: .infinity, minHeight: 44)
                        .foregroundStyle(Color.ink)
                        .background(selected ? Color.mango : Color.paper, in: RoundedRectangle(cornerRadius: 12))
                        .contentShape(Rectangle())
                }
                .accessibilityAddTraits(selected ? [.isSelected] : [])
                .accessibilityIdentifier("owner-minutes-" + String(n))
            }
        }
    }

    private var plan: String {
        guard let state = shift.effective(stand) else {
            return t("Elige tu estado. Al terminar el aviso, vuelve a aplicar el horario.",
                     "Choose your status. Your schedule applies again when the update ends.")
        }
        let end = now.addingTimeInterval(TimeInterval(shift.minutes * 60))
        let target = min(end, expires ?? end)
        let name = OwnerDeskShift.label(state, stand: stand, english: english)
        var description = name + t(" hasta las ", " until ") + until(target) + t(" · Hora de Playa", " · Playa time")
        if state == .open && !shift.sold.isEmpty {
            description += t(" · Disponibles ", " · Available ") + "\(stand.items.count - shift.sold.count)/\(stand.items.count)"
        }
        return description
    }

    var body: some View {
        let cols = Array(repeating: GridItem(.flexible(), spacing: 8), count: size.isAccessibilitySize ? 1 : 2)
        VStack(alignment: .leading, spacing: 0) {
            current
            VStack(alignment: .leading, spacing: 12) {
                HStack {
                    Text(t("Nuevo aviso", "New update")).font(.display(23))
                    Spacer()
                    if dirty {
                        Button(t("Deshacer", "Reset"), action: reset).font(.footnote.bold())
                            .foregroundStyle(Color.lagoon).frame(minHeight: 44)
                            .accessibilityIdentifier("owner-reset-draft")
                    }
                }
                LazyVGrid(columns: cols, spacing: 8) {
                    ForEach([Opening.open, .closed, .rain, .soldOut], id: \.self) { state in
                        stateButton(state)
                    }
                }
                Text(t("Mostrar durante", "Show for")).font(.subheadline.bold())
                durations
                Text(plan).font(.footnote.weight(.medium)).foregroundStyle(Color.slate)
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityIdentifier("owner-plan")
                // A changed notice has one action pinned below the scroll view.
                // Renewing an existing notice without edits is a separate action.
                if !dirty, shift.status != nil {
                    Button { publish(shift) } label: {
                        LargeAction(label: t("Renovar aviso", "Renew update"), symbol: "arrow.clockwise")
                    }
                    .accessibilityIdentifier("owner-renew-notice")
                }
            }
            .padding(16).buttonStyle(.plain)
        }
        .borderPaper().clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
    }
}

struct OwnerDeskStock: View {
    let stand: Stand
    let shift: OwnerDeskShift
    let english: Bool
    let change: (OwnerDeskShift) -> Void
    let price: (Product) -> Void
    let edit: () -> Void

    @State private var query = ""
    @State private var soldOnly = false
    @Environment(\.dynamicTypeSize) private var typeSize

    private func t(_ es: String, _ en: String) -> String { english ? en : es }
    private var soldLabel: String { stand.laundry ? t("Sin cupo", "Booked") : t("Agotado", "Sold out") }
    private var canMark: Bool { shift.status == .open }

    private var filtered: [Product] {
        let words = query.terms
        return stand.items.filter { item in
            if soldOnly && !shift.sold.contains(item.id) { return false }
            let names = (item.name.es + " " + item.name.en).folded
            return words.allSatisfy { names.contains($0) }
        }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text(stand.laundry ? t("Servicios", "Services") : t("Mi menú", "My menu"))
                    .font(.display(24)).accessibilityAddTraits(.isHeader)
                Spacer()
                Button(action: edit) {
                    Label(t("Editar", "Edit"), systemImage: "pencil")
                        .font(.subheadline.bold()).frame(minHeight: 44)
                }.accessibilityIdentifier("owner-edit")
            }
            Text(canMark ?
                 t("Marca lo que ya no tienes y guarda el aviso. Toca un precio para cambiarlo.",
                   "Mark items that are no longer available and save the update. Tap a price to change it.") :
                 t("Elige Abierto para ajustar la disponibilidad. Puedes cambiar precios en cualquier momento.",
                   "Choose Open to adjust availability. You can edit prices at any time."))
                .font(.footnote).foregroundStyle(Color.slate)
                .fixedSize(horizontal: false, vertical: true)
            if !canMark {
                Button {
                    var draft = shift
                    draft.choose(.open, stand: stand)
                    change(draft)
                } label: {
                    Label(t("Elegir Abierto", "Select Open"), systemImage: "storefront")
                        .font(.subheadline.bold()).frame(minHeight: 44)
                }.accessibilityIdentifier("owner-stock-open")
            }
            if stand.items.count > 6 || !query.isEmpty || soldOnly { filters }
            if filtered.isEmpty {
                Text(t("No hay coincidencias.", "No matches.")).font(.subheadline).foregroundStyle(Color.slate)
            }
            LazyVStack(alignment: .leading, spacing: 12) {
                ForEach(filtered) { item in
                    Divider()
                    if typeSize.isAccessibilitySize {
                        VStack(alignment: .leading, spacing: 8) {
                            markButton(item)
                            priceButton(item)
                        }
                    } else {
                        HStack(alignment: .center, spacing: 8) {
                            markButton(item)
                            priceButton(item)
                        }
                    }
                }
            }
        }
        .padding(16).frame(maxWidth: .infinity, alignment: .leading).borderPaper()
    }

    private var filters: some View {
        VStack(spacing: 6) {
            HStack {
                Image(systemName: "magnifyingglass").foregroundStyle(Color.slate)
                TextField(t("Buscar en la lista", "Search the list"), text: $query)
                    .autocorrectionDisabled().submitLabel(.search)
                    .accessibilityIdentifier("owner-search")
                if !query.isEmpty {
                    Button { query = "" } label: { Pebble(symbol: "xmark", shade: .paper) }
                        .accessibilityLabel(t("Borrar búsqueda", "Clear search"))
                }
            }.padding(.horizontal, 12).frame(minHeight: 48).background(Color.paper, in: RoundedRectangle(cornerRadius: 13))
            Toggle(stand.laundry ? t("Solo sin cupo", "Booked only") : t("Solo agotados", "Sold out only"),
                   isOn: $soldOnly)
                .font(.subheadline.bold()).frame(minHeight: 44).accessibilityIdentifier("owner-only-sold")
        }
    }

    private func markButton(_ item: Product) -> some View {
        let sold = (canMark || shift.status == .soldOut) && shift.sold.contains(item.id)
        return Button {
            guard canMark else { return }
            var next = shift
            if !next.sold.insert(item.id).inserted { next.sold.remove(item.id) }
            change(next)
        } label: {
            HStack(spacing: 10) {
                if canMark || sold {
                    Image(systemName: sold ? "checkmark.square.fill" : "square")
                        .font(.title3).foregroundStyle(sold ? Color.orangeInk : Color.lagoon)
                }
                VStack(alignment: .leading, spacing: 4) {
                    Text(verbatim: item.name.text(english))
                        .font(.subheadline.weight(.semibold)).multilineTextAlignment(.leading)
                        .fixedSize(horizontal: false, vertical: true)
                    if sold { Text(soldLabel).font(.caption.bold()).foregroundStyle(Color.orangeInk) }
                }
            }.frame(maxWidth: .infinity, minHeight: 48, alignment: .leading).contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .disabled(!canMark)
        .accessibilityLabel(Text(verbatim: item.name.text(english) + " · " + soldLabel))
        .accessibilityValue(sold ? t("Sí", "Yes") : t("No", "No"))
        .accessibilityAddTraits(sold ? [.isSelected] : [])
        .accessibilityIdentifier("owner-stock-" + item.id)
    }

    private func priceButton(_ item: Product) -> some View {
        Button { price(item) } label: {
            HStack(spacing: 5) {
                Text(verbatim: "$\(item.price)").font(.subheadline.monospacedDigit().bold())
                Image(systemName: "pencil").font(.footnote.bold())
            }
            .foregroundStyle(Color.lagoon)
            .padding(.horizontal, 10).frame(minHeight: 44)
            .background(Color.leaf, in: RoundedRectangle(cornerRadius: 13))
        }
        .fixedSize(horizontal: true, vertical: false).buttonStyle(.plain)
        .accessibilityLabel(Text(verbatim: t("Cambiar precio de ", "Change price for ") + item.name.text(english)))
        .accessibilityValue(Text(verbatim: "$\(item.price) MXN"))
        .accessibilityIdentifier("owner-price-" + item.id)
    }
}
