import SwiftUI

// The phone demo edits only bundled examples. Authenticated changes use the owner web portal.
struct SampleEditor: View {
    @EnvironmentObject var m: MarketStore
    let stand: Stand
    let mode: Int
    @Binding var updated: Bool
    @State private var itemID = ""
    @State private var price = ""
    @State private var offset = 1
    @State private var type = "closed"
    @State private var from = Date()
    @State private var to = Date()
    @State private var sampleDay = ""
    @State private var dayChanged = false
    @FocusState private var typing: Bool

    var product: Product? { stand.items.first(where: { $0.id == itemID }) ?? stand.items.first }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            if mode == 1, let item = product {
                Text(m.t("Precio por unidad","Price per unit")).font(.headline)
                Picker(m.t("Artículo","Item"), selection: $itemID) {
                    ForEach(stand.items) { entry in
                        Text(entry.name.text(m.en)).tag(entry.id)
                    }
                }
                .onChange(of: itemID) { _,_ in price = ""; updated = false }
                Text(m.t("Actual","Current") + " · $\(item.price) MXN").font(.callout)
                HStack {
                    Text("$")
                    TextField(m.t("Nuevo precio","New price"), text: $price)
                        .keyboardType(.numberPad).focused($typing)
                        .onChange(of:price) { _,_ in updated = false }
                    Text("MXN")
                }.padding(14).borderPaper(14)
                let next = WholePesos.parse(price, upTo: 999_999)
                if !price.isEmpty && next == nil {
                    Text(m.t("Escribe de 1 a 999999 pesos enteros.","Enter 1 to 999999 whole pesos."))
                        .font(.footnote).foregroundStyle(Color.orangeInk)
                }
                Button {
                    typing = false
                    guard let next else { return }
                    updated = m.simulatePrice(stand.id, item: item.id, value: next)
                } label: {
                    LargeAction(label: m.t("Cambiar el precio de ejemplo","Update sample price"), symbol:"tag")
                }
                .disabled(next == nil || next == item.price)
                .opacity(next == nil || next == item.price ? 0.50 : 1)
            } else {
                schedule
            }
            if updated {
                Label(m.t("Ejemplo actualizado","Example updated"),systemImage:"checkmark.circle.fill")
                    .font(.callout.bold()).foregroundStyle(Color.lagoon)
            }
        }
        .onAppear { itemID = product?.id ?? ""; loadDay() }
    }

    private var schedule: some View {
        VStack(alignment:.leading, spacing:12) {
            Text(m.t("Horario especial","Special hours")).font(.headline)
            Text(m.t("Solo para la fecha elegida. El aviso en vivo tiene prioridad. Hora de Playa.",
                     "Applies to one date in Playa time. A live update takes priority."))
                .font(.footnote).foregroundStyle(Color.slate)
            Picker(m.t("Fecha","Day"),selection:$offset) {
                Text(m.t("Hoy","Today")).tag(0)
                Text(m.t("Mañana","Tomorrow")).tag(1)
            }.pickerStyle(.segmented)
            .onChange(of:offset) { _,_ in loadDay() }
            Picker(m.t("Tipo de horario","Schedule"),selection:$type) {
                Text(m.t("Cerrado","Closed")).tag("closed")
                Text(m.t("Otro horario","Set times")).tag("hours")
                Text(m.t("Habitual","Regular")).tag("clear")
            }.pickerStyle(.segmented)
            if type == "hours" {
                DatePicker(m.t("Abre","Opens"), selection:$from, displayedComponents:.hourAndMinute)
                DatePicker(m.t("Cierra","Closes"), selection:$to, displayedComponents:.hourAndMinute)
            }
            let entry = SpecialHours(day: sampleDay, mode:type,
                opens: type == "hours" ? SpecialHours.clock(from) : nil,
                closes: type == "hours" ? SpecialHours.clock(to) : nil)
            let valid = type == "clear" || entry.active(at:m.now)
            if dayChanged {
                Text(m.t("Cambió el día. Vuelve a elegir la fecha.","The day changed. Choose the date again."))
            } else if !valid {
                Text(m.t("Elige dos horas distintas.","Choose different opening and closing times."))
            } else {
                Text(type == "clear" ? stand.hours.text(m.en) : entry.description(at:m.now,en:m.en))
                    .font(.callout.bold()).foregroundStyle(Color.lagoon)
            }
            Button {
                guard sampleDay == SpecialHours.date(Date(),offset:offset) else {
                    loadDay(); dayChanged = true
                    return
                }
                dayChanged = false
                updated = m.simulateHours(stand.id, day:sampleDay, entry:type == "clear" ? nil : entry)
            } label: {
                LargeAction(label: m.t("Aplicar horario al ejemplo","Update sample hours"),symbol:"calendar")
            }.disabled(!valid).opacity(valid ? 1 : 0.50)
            .accessibilityIdentifier("apply-schedule")
        }
        .environment(\.timeZone, SpecialHours.zone)
        .onChange(of:type) { _,_ in updated = false }
        .onChange(of:from) { _,_ in updated = false }
        .onChange(of:to) { _,_ in updated = false }
    }

    private func loadDay() {
        let date = Date()
        sampleDay = SpecialHours.date(date, offset:offset)
        let entry = stand.schedule(at: date).first { $0.day == sampleDay }
        type = entry?.mode ?? "closed"
        func time(_ value: String) -> Date {
            let parts = value.split(separator:":").compactMap { Int($0) }
            guard parts.count == 2 else { return date }
            return SpecialHours.calendar.date(bySettingHour:parts[0],minute:parts[1],second:0,of:date) ?? date
        }
        from = time(entry?.opens ?? "18:00")
        to = time(entry?.closes ?? "23:00")
        dayChanged = false
        updated = false
    }
}
