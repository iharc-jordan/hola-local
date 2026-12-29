import SwiftUI

// Read-only copy of exactly what is under review. The owner can check a full
// destination and number here without leaving the app or following a link.
struct SetupPreview: View {
    let profile: SetupProfile
    let english: Bool

    private func t(_ es: String, _ en: String) -> String { english ? en : es }

    var body: some View {
        let p = profile.normalized
        return VStack(alignment: .leading, spacing: 0) {
            Artwork(name: p.art)
                .aspectRatio(1.86, contentMode: .fit)
                .overlay(alignment: .bottomLeading) {
                    Text(t("Vista previa", "Preview"))
                        .font(.caption.bold()).padding(.horizontal, 11).padding(.vertical, 6)
                        .background(Color.mango, in: Capsule()).padding(12)
                }
            VStack(alignment: .leading, spacing: 15) {
                VStack(alignment: .leading, spacing: 6) {
                    Text(verbatim: p.name)
                        .font(.display(30)).accessibilityAddTraits(.isHeader)
                        .accessibilityIdentifier("setup-preview-name")
                    let category = SetupProfile.category(p.kind).text(english)
                    let description = p.tagline.text(english)
                    Text(verbatim: category == description ? description : category + " · " + description)
                        .font(.subheadline).foregroundStyle(Color.slate)
                        .accessibilityIdentifier("setup-preview-tagline")
                }
                visit(p)
                Divider()
                HStack(alignment: .firstTextBaseline) {
                    Text(p.kind == "laundry" ? t("Servicios", "Services") : t("Menú", "Menu"))
                        .font(.display(25)).accessibilityAddTraits(.isHeader)
                    Spacer()
                    Text("MXN").font(.caption.bold()).tracking(1.4).foregroundStyle(Color.slate)
                }
                ForEach(p.items) { item in
                    if item.id != p.items.first?.id { Divider() }
                    product(item, food: p.kind == "food")
                }
            }.padding(16)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .foregroundStyle(Color.ink)
        .background(Color.cream)
        .clipShape(RoundedRectangle(cornerRadius: 20, style: .continuous))
        .overlay(RoundedRectangle(cornerRadius: 20, style: .continuous).stroke(Color.edge))
        .fixedSize(horizontal: false, vertical: true)
        .allowsHitTesting(false)
    }

    private func visit(_ p: SetupProfile) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            line("mappin.and.ellipse", t("Referencia", "Landmark"), p.landmark.text(english), "landmark")
            line("clock", t("Horario", "Hours"), p.hours.text(english), "hours")
            let payments = p.payments.map { SetupProfile.method($0).text(english) }.joined(separator: " · ")
            line("wallet.bifold", t("Pagos", "Payments"), payments, "payments")
            if let phone = p.whatsapp {
                line("phone", "WhatsApp", "WhatsApp · +" + phone, "whatsapp")
            }
            if let address = p.mapsUrl {
                line("map", t("Enlace del mapa", "Map link"), address, "maps")
            }
        }
    }

    private func line(_ icon: String, _ title: String, _ value: String, _ key: String) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 8) {
            Image(systemName: icon).foregroundStyle(Color.lagoon).frame(width: 22)
                .accessibilityHidden(true)
            Text(verbatim: value).fixedSize(horizontal: false, vertical: true)
                .accessibilityLabel(Text(verbatim: title + " · " + value))
                .accessibilityIdentifier("setup-preview-" + key)
        }.font(.subheadline)
    }

    private func product(_ item: Product, food: Bool) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .firstTextBaseline) {
                Text(verbatim: item.name.text(english)).font(.headline)
                    .fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 8)
                Text(verbatim: "$\(item.price)").font(.headline.monospacedDigit())
                    .foregroundStyle(Color.lagoon).layoutPriority(1)
            }
            if english && item.name.en != item.name.es {
                Text(verbatim: item.name.es).italic().font(.footnote).foregroundStyle(Color.lagoon)
            }
            Text(verbatim: item.detail.text(english)).font(.subheadline).foregroundStyle(Color.slate)
                .fixedSize(horizontal: false, vertical: true)
            if food && item.meal {
                Label(t("Comida para una persona", "A meal for one"), systemImage: "fork.knife")
                    .font(.caption.bold()).foregroundStyle(Color.lagoon)
            }
        }
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("setup-preview-item-" + item.id)
    }
}
