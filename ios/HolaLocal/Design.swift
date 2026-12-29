import SwiftUI
import UIKit

extension Color {
    static let paper = Color(red: 0.984, green: 0.969, blue: 0.933)
    static let cream = Color(red: 1, green: 0.995, blue: 0.98)
    static let ink = Color(red: 0.0706, green: 0.18, blue: 0.17)
    static let lagoon = Color(red: 0, green: 0.388, blue: 0.333)
    static let leaf = Color(red: 0.84, green: 0.934, blue: 0.858)
    static let papaya = Color(red: 0.995, green: 0.361, blue: 0.196)
    static let orangeInk = Color(red: 0.64, green: 0.197, blue: 0.055)
    static let mango = Color(red: 1, green: 0.8, blue: 0.33)
    static let sand = Color(red: 0.985, green: 0.917, blue: 0.765)
    static let slate = Color(red: 0.295, green: 0.374, blue: 0.356)
    static let edge = Color.ink.opacity(0.14)
}

extension Font {
    static func display(_ size: CGFloat) -> Font {
        .custom("BarrioDisplay-Regular", size: size, relativeTo: size > 27 ? .title : .headline)
    }
}

extension View {
    func borderPaper(_ radius: CGFloat = 20) -> some View {
        background(Color.cream, in: RoundedRectangle(cornerRadius: radius, style: .continuous))
            .overlay(RoundedRectangle(cornerRadius: radius, style: .continuous).stroke(Color.edge, lineWidth: 1))
    }
    func contentColumn() -> some View {
        frame(maxWidth: 620, alignment: .leading).frame(maxWidth: .infinity)
    }
}

struct Artwork: View {
    let name: String
    var body: some View {
        GeometryReader { geo in
            if ["mark","ice","corn","tacos","stand","wash","icon"].contains(name),
               let image = UIImage(named: "art/" + name + ".png") {
                Image(uiImage: image)
                    .resizable().scaledToFill()
                    .frame(width: geo.size.width, height: geo.size.height)
                    .clipped()
            } else {
                Color.mango.overlay(Image(systemName: "storefront.fill").font(.title))
            }
        }
        .accessibilityHidden(true)
    }
}

struct LargeAction: View {
    let label: String
    var symbol: String? = nil
    var tint: Color = .lagoon
    var body: some View {
        HStack(spacing: 9) {
            if let symbol { Image(systemName: symbol) }
            Text(label).multilineTextAlignment(.center)
        }
        .font(.headline)
        .padding(.horizontal, 12).padding(.vertical, 14)
        .frame(maxWidth: .infinity, minHeight: 52)
        .foregroundStyle(tint == .mango ? Color.ink : .white)
        .background(tint, in: RoundedRectangle(cornerRadius: 17, style: .continuous))
        .contentShape(Rectangle())
    }
}

struct Pebble: View {
    var symbol: String
    var shade: Color = .cream
    var ink: Color = .ink
    var body: some View {
        Image(systemName: symbol).font(.system(size: 18, weight: .semibold))
            .foregroundStyle(ink).frame(width: 44, height: 44)
            .background(shade, in: Circle()).contentShape(Circle())
    }
}

struct BrandBar: View {
    @EnvironmentObject var m: MarketStore
    var body: some View {
        HStack(spacing: 6) {
            Button { m.overlay = .helper } label: {
                ViewThatFits(in: .horizontal) {
                    HStack(spacing: 6) {
                        Artwork(name: "mark").frame(width: 36, height: 36)
                        Text("Hola Local").font(.display(24))
                    }.fixedSize()
                    HStack(spacing: 5) {
                        Artwork(name: "mark").frame(width: 32, height: 32)
                        Text("Hola Local").font(.display(19))
                    }.fixedSize()
                    HStack(spacing: 4) {
                        Artwork(name: "mark").frame(width: 32, height: 32)
                        Text("Hola\nLocal").font(.display(16))
                    }.fixedSize()
                    Artwork(name: "mark").frame(width: 40, height: 40)
                }
                .foregroundStyle(Color.ink)
                .frame(minWidth: 44, minHeight: 44)
                .contentShape(Rectangle())
            }.accessibilityLabel(m.t("Acerca de Hola Local","About Hola Local"))
            Spacer(minLength: 2)
            Button { m.en.toggle() } label: {
                Text(m.en ? "ES" : "EN").font(.subheadline.bold())
                    .frame(minWidth: 44, minHeight: 44).foregroundStyle(Color.ink)
                    .background(Color.cream, in: Circle()).overlay(Circle().stroke(Color.edge))
            }
            .accessibilityLabel(m.en ? "Cambiar a español" : "Switch to English")
            Button { m.overlay = .business } label: {
                ViewThatFits(in: .horizontal) {
                    Label(m.t("Mi negocio","My business"), systemImage: "storefront")
                        .font(.caption.bold()).fixedSize()
                        .frame(minHeight: 44).padding(.horizontal, 11)
                        .foregroundStyle(Color.paper).background(Color.ink, in: Capsule())
                    VStack(spacing: 2) {
                        Image(systemName: "storefront")
                        Text(m.t("Mi negocio","My business")).font(.caption2.bold())
                            .multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true)
                    }
                    .foregroundStyle(Color.ink).padding(.horizontal, 5).padding(.vertical, 4)
                    .frame(minWidth: 64, minHeight: 44)
                    .background(Color.leaf, in: RoundedRectangle(cornerRadius: 13))
                }.layoutPriority(1)
            }.accessibilityLabel(m.t("Mi negocio","My business")).accessibilityIdentifier("merchant")
        }.buttonStyle(.plain)
    }
}

struct TabStrip: View {
    @EnvironmentObject var m: MarketStore
    var body: some View {
        HStack(spacing: 4) {
            tab(.nearby, "safari", m.t("Explorar","Explore"))
            tab(.counter, "text.bubble", m.t("Al pedir","Counter"))
            tab(.favorites, "heart", m.t("Guardados","Saved"))
        }
        .padding(.horizontal, 12).padding(.top, 8).padding(.bottom, 3)
        .background(Color.cream.ignoresSafeArea(edges: .bottom))
        .overlay(alignment: .top) { Divider() }
    }

    func tab(_ tab: SectionTab, _ symbol: String, _ name: String) -> some View {
        let selected = m.tab == tab
        return Button {
            m.go(tab)
        } label: {
            VStack(spacing: 4) {
                Image(systemName: selected ? symbol + ".fill" : symbol)
                    .font(.system(size: 20, weight: .medium))
                Text(name).font(.caption.weight(.semibold)).lineLimit(1).minimumScaleFactor(0.72)
            }
            .frame(maxWidth: .infinity, minHeight: 51)
            .foregroundStyle(selected ? Color.lagoon : .slate)
            .background(selected ? Color.leaf : .clear, in: RoundedRectangle(cornerRadius: 17))
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityAddTraits(selected ? [.isSelected] : [])
        .accessibilityIdentifier("tab-\(tab.rawValue)")
        .sensoryFeedback(.selection, trigger: selected) { _, new in new }
    }
}

struct SampleNotice: View {
    @EnvironmentObject var m: MarketStore
    var detail = false
    var body: some View {
        if m.demo {
            HStack(spacing: 7) {
                Image(systemName: "sparkles")
                Text(detail ? m.t("Ejemplo ficticio · Sin pedidos reales", "Fictional example · No real orders") :
                        m.t("Ejemplos · Negocios y precios ficticios", "Samples · Fictional places and prices"))
                    .fixedSize(horizontal: false, vertical: true)
                if m.demoOnly && !m.real.isEmpty {
                    Spacer()
                    Button(m.t("Salir del ejemplo","Exit samples")) {
                        m.go(.nearby)
                        m.demoOnly = false
                        m.filter = Picks()
                    }.fontWeight(.bold)
                }
            }
            .font(.caption.weight(.semibold)).foregroundStyle(Color.orangeInk)
            .padding(.vertical, 8).padding(.horizontal, 12)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color.papaya.opacity(0.105), in: RoundedRectangle(cornerRadius: 11))
        }
        if m.checked && !m.online && !m.demoOnly {
            Label(m.t("Sin conexión. Confirma los precios y horarios.", "Offline. Check prices and hours in person."), systemImage: "wifi.slash")
                .font(.footnote).foregroundStyle(Color.slate).padding(.vertical, 4)
        }
    }
}

struct ItemHeart: View {
    @EnvironmentObject var m: MarketStore
    let stand: Stand
    var body: some View {
        let yes = m.hearts.contains(stand.id)
        Button { m.toggle(stand) } label: {
            Pebble(symbol: yes ? "heart.fill" : "heart", ink: yes ? .orangeInk : .ink)
        }
        .buttonStyle(.plain)
        .accessibilityLabel((yes ? m.t("Quitar de guardados", "Unsave") : m.t("Guardar", "Save")) + " " + stand.name)
        .sensoryFeedback(.selection, trigger: yes)
    }
}

enum Regional {
    static func string(_ value: Date?, en: Bool, clock: Bool = false) -> String {
        guard let value else { return "—" }
        let f = DateFormatter()
        f.locale = Locale(identifier: en ? "en_US" : "es_MX")
        f.timeZone = TimeZone(identifier: "America/Cancun")
        f.dateFormat = clock ? (en ? "h:mm a" : "HH:mm") : (en ? "MMM d" : "d MMM")
        return f.string(from: value)
    }
}

struct StatusBadge: View {
    @EnvironmentObject var m: MarketStore
    let stand: Stand
    var small = false
    var body: some View {
        let state = stand.state(at: m.now, online: m.online)
        HStack(spacing: 5) {
            Image(systemName: state.symbol)
            Text(state.label(m.en))
            if !small && state != .unknown && state != .scheduledClosed {
                Text("· " + m.t("hasta ", "until ") + Regional.string(stand.until, en: m.en, clock: true))
            }
        }
        .font(.caption.bold())
        .foregroundStyle(state.paused ? Color.orangeInk : state == .open ? Color.lagoon : Color.slate)
        .padding(.horizontal, small ? 8 : 11).padding(.vertical, small ? 5 : 8)
        .background(small ? (state.paused ? Color.sand : state == .open ? Color.leaf : Color.edge) : .cream, in: Capsule())
    }
}

struct Tag: View {
    let title: String
    var icon: String? = nil
    var selected = false
    var accent = false
    var body: some View {
        HStack(spacing: 7) {
            if let icon { Image(systemName: icon) }
            Text(title)
        }
        .font(.subheadline.weight(.semibold))
        .padding(.horizontal, 14).frame(minHeight: 40)
        .foregroundStyle(selected ? Color.cream : .ink)
        .background(selected ? Color.ink : (accent ? Color.mango : .cream), in: Capsule())
        .overlay(Capsule().stroke(selected || accent ? Color.clear : .edge))
        .frame(minHeight: 44).contentShape(Capsule())
    }
}

struct SheetTop: View {
    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject var m: MarketStore
    let heading: String
    var body: some View {
        HStack {
            Text(heading).font(.display(27)).foregroundStyle(Color.ink)
                .fixedSize(horizontal: false, vertical: true).accessibilityAddTraits(.isHeader)
            Spacer()
            Button { dismiss() } label: { Pebble(symbol: "xmark", shade: .ink.opacity(0.07)) }
                .accessibilityLabel(m.t("Cerrar","Close")).accessibilityIdentifier("dismiss-sheet")
        }.padding(.top, 10)
    }
}

struct StepperPill: View {
    let name: String
    @Binding var value: Int
    var minimum = 0
    var maximum = 24
    var always = false
    var body: some View {
        HStack(spacing: 0) {
            if value > minimum || always {
                Button { value = max(minimum, value - 1) } label: {
                    Image(systemName: "minus").frame(width: 44, height: 44)
                }.disabled(value <= minimum).accessibilityLabel(Text("−1 " + name))
                Text("\(value)").font(.headline.monospacedDigit()).frame(minWidth: 19)
                    .accessibilityLabel(Text("\(value) " + name))
            }
            Button { value = min(maximum, value + 1) } label: {
                Image(systemName: "plus").frame(width: 44, height: 44)
            }.disabled(value >= maximum).accessibilityLabel(Text("+1 " + name))
        }
        .font(.body.bold()).buttonStyle(.plain)
        .foregroundStyle(value == minimum && !always ? Color.white : Color.ink)
        .background(value == minimum && !always ? Color.lagoon : Color.leaf, in: Capsule())
        .fixedSize(horizontal: true, vertical: false)
        .sensoryFeedback(.selection, trigger: value)
    }
}
