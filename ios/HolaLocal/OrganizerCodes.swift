import SwiftUI
import UIKit

// Ephemeral only. The token stays in the fragment, the PIN never enters a URL,
// and neither value goes into the organizer's account snapshot.
struct OrganizerPass {
    let id, purpose, version, pin, login: String
    let profile: SetupProfile
    let ends: Date
    let url: URL

    init?(_ result: DeskSnapshot, id: String, purpose: String) {
        guard result.id == id, result.purpose == purpose, !result.login.isEmpty,
              let profile = result.profile, profile.id == id,
              let token = result.token, token.range(of: #"\A[a-f0-9]{40}\z"#, options: .regularExpression) != nil,
              let pin = result.pin, pin.range(of: #"\A[0-9]{6}\z"#, options: .regularExpression) != nil,
              let version = result.version, !version.isEmpty,
              let ends = result.ends, ends > Date(),
              var parts = URLComponents(string: "https://hola-local-playa.vercel.app/manage.html?lang=es")
        else { return nil }
        parts.fragment = "claim=" + token
        guard let url = parts.url else { return nil }
        self.id = id
        self.purpose = purpose
        self.version = version
        self.pin = pin
        self.login = result.login
        self.profile = profile
        self.ends = ends
        self.url = url
    }
}

// Render just the encoded link with a quiet zone. QRPanel.render uses the same
// Core Image filter, error correction and software renderer as the visitor app.
private struct OrganizerCode: View {
    let url: URL
    let label, identifier: String
    let english: Bool
    @State private var image: UIImage?
    @State private var failed = false

    var body: some View {
        Group {
            if let image {
                Image(uiImage: image).interpolation(.none).resizable().scaledToFit()
                    .frame(maxWidth: 234).padding(24)
                    .background(Color.white, in: RoundedRectangle(cornerRadius: 20))
                    .accessibilityLabel(Text(label)).accessibilityIdentifier(identifier)
            } else if failed {
                Text(english ? "QR unavailable. Share the link below." :
                     "No se pudo generar el QR. Comparte el enlace de abajo.")
                    .font(.callout).foregroundStyle(Color.orangeInk)
            } else {
                ProgressView().frame(height: 215)
            }
        }
        .frame(maxWidth: .infinity)
        .task(id: url) {
            image = nil
            failed = false
            let link = url
            let result = await Task.detached(priority: .userInitiated) { QRPanel.render(link) }.value
            guard !Task.isCancelled else { return }
            image = result
            failed = result == nil
        }
    }
}

struct OrganizerCountdown: View {
    let ends: Date
    let english: Bool
    var body: some View {
        TimelineView(.periodic(from: .now, by: 1)) { tick in
            let seconds = max(0, Int(ceil(ends.timeIntervalSince(tick.date))))
            let clock = String(format: "%02d:%02d", seconds / 60, seconds % 60)
            let title = seconds == 0 ? (english ? "Expired" : "Venció") :
                (english ? "Expires in " : "Vence en ") + clock
            Label(title, systemImage: "timer")
                .font(.subheadline.monospacedDigit().weight(.semibold))
                .foregroundStyle(seconds < 120 ? Color.orangeInk : Color.lagoon)
                .accessibilityIdentifier("organizer-countdown")
        }
    }
}

struct OrganizerPrivateCode: View {
    let pass: OrganizerPass
    let english: Bool
    @Environment(\.scenePhase) private var phase
    @State private var showPIN = false

    private func t(_ es: String, _ en: String) -> String { english ? en : es }

    var body: some View {
        VStack(alignment: .leading, spacing: 13) {
            Label(t("PRIVADO · SOLO PARA LA PERSONA RESPONSABLE", "PRIVATE · FOR THE OWNER ONLY"),
                  systemImage: "lock.fill")
                .font(.caption.bold()).foregroundStyle(Color.orangeInk)
            Text(pass.profile.name).font(.display(28)).accessibilityAddTraits(.isHeader)
            OrganizerCountdown(ends: pass.ends, english: english)
            TimelineView(.periodic(from: .now, by: 1)) { tick in
                if pass.ends <= tick.date {
                    Text(t("El código venció. Revisa el estado antes de generar otro.",
                           "The code expired. Check its status before issuing another."))
                        .foregroundStyle(Color.orangeInk)
                } else if phase == .active {
                    if showPIN { spokenPIN } else { scan }
                } else {
                    Label(t("Acceso privado oculto", "Private access hidden"), systemImage: "lock.fill")
                        .frame(maxWidth: .infinity, minHeight: 200)
                }
            }
            Text(pass.purpose == "recover" ?
                 t("La persona responsable elige una contraseña nueva en su teléfono. La ficha no cambia.",
                   "The owner chooses a new password on their phone. The listing stays unchanged.") :
                 t("En su teléfono, la persona responsable revisa la ficha, elige una contraseña y confirma.",
                   "On their phone, the owner reviews the listing, chooses a password and confirms."))
                .font(.footnote).foregroundStyle(Color.slate)
            Text(t("Usuario", "Username") + " · " + pass.login).font(.callout.bold())
        }
        .padding(16).borderPaper()
        .privacySensitive()
        .onChange(of: phase) { _, now in if now != .active { showPIN = false } }
        .task(id: showPIN) {
            guard showPIN else { return }
            do { try await Task.sleep(for: .seconds(35)) } catch { return }
            if !Task.isCancelled { showPIN = false }
        }
    }

    private var scan: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(t("1. Pídele que escanee con su teléfono.", "1. Ask the owner to scan with their phone."))
                .font(.headline)
            OrganizerCode(url: pass.url, label: t("QR privado de acceso", "Private access QR"),
                          identifier: "organizer-owner-qr", english: english)
                .id(pass.version)
            Button { showPIN = true } label: {
                LargeAction(label: t("2. Mostrar PIN", "2. Show PIN"), symbol: "eye")
            }
            .buttonStyle(.plain).accessibilityIdentifier("organizer-show-pin")
            ShareLink(item: pass.url) {
                Label(t("Compartir solo el enlace privado", "Share only the private link"),
                      systemImage: "square.and.arrow.up")
                    .font(.subheadline.bold()).foregroundStyle(Color.lagoon)
                    .frame(maxWidth: .infinity, minHeight: 44)
            }
            .accessibilityIdentifier("organizer-private-share")
        }
    }

    private var spokenPIN: some View {
        VStack(spacing: 15) {
            Text(t("Dile los seis dígitos en persona.", "Read these six digits aloud in person.")).font(.headline)
            Text(verbatim: pass.pin)
                .font(.system(.largeTitle, design: .monospaced, weight: .bold)).tracking(5)
                .lineLimit(1).minimumScaleFactor(0.6).padding(.vertical, 25)
                .frame(maxWidth: .infinity)
                .background(Color.sand, in: RoundedRectangle(cornerRadius: 17))
                .accessibilityLabel(Text(pass.pin.map { String($0) }.joined(separator: " ")))
                .accessibilityIdentifier("organizer-pin")
            Text(t("No envíes el PIN junto con el enlace.", "Keep the PIN separate from the link."))
                .font(.subheadline.weight(.semibold)).foregroundStyle(Color.orangeInk)
            Button { showPIN = false } label: {
                LargeAction(label: t("Ocultar PIN y volver al QR", "Hide PIN and return to QR"), symbol: "eye.slash")
            }
            .buttonStyle(.plain).accessibilityIdentifier("organizer-pin-hide")
        }.multilineTextAlignment(.center)
    }
}

struct OrganizerCustomerCode: View {
    let business: DeskBusiness
    let english: Bool
    let practice: Bool
    let confirmed: Date
    @State private var en = false
    @Environment(\.scenePhase) private var phase

    private func t(_ es: String, _ en: String) -> String { english ? en : es }

    private var link: URL? {
        guard !practice, business.state == "active", !business.id.hasPrefix("demo-"),
              business.id.range(of: #"\A[a-z0-9][a-z0-9-]{0,63}\z"#, options: .regularExpression) != nil,
              var parts = URLComponents(string: "https://hola-local-playa.vercel.app/") else { return nil }
        parts.queryItems = [URLQueryItem(name: "lang", value: en ? "en" : "es"),
                            URLQueryItem(name: "stand", value: business.id)]
        return parts.url
    }

    var body: some View {
        TimelineView(.periodic(from: .now, by: 1)) { tick in
            if phase == .active, business.expiresAt > tick.date,
               tick.date.timeIntervalSince(confirmed) < 35, let url = link {
                VStack(alignment: .leading, spacing: 14) {
                    Label(t("QR PARA CLIENTES", "CUSTOMER QR"), systemImage: "storefront.fill")
                        .font(.caption.bold()).tracking(1.2).foregroundStyle(Color.lagoon)
                    Text(t("Abre el menú sin instalar la app.", "Opens the menu without installing the app."))
                        .font(.headline)
                    Picker(t("Idioma del menú", "Menu language"), selection: $en) {
                        Text("Español").tag(false)
                        Text("English").tag(true)
                    }
                    .pickerStyle(.segmented).accessibilityIdentifier("organizer-customer-language")
                    OrganizerCode(url: url, label: t("QR público del menú", "Public menu QR"),
                                  identifier: "organizer-public-qr", english: english)
                        .id(url)
                    ShareLink(item: url) {
                        LargeAction(label: t("Compartir menú público", "Share public menu"), symbol: "square.and.arrow.up")
                    }
                    .buttonStyle(.plain).accessibilityIdentifier("organizer-public-share")
                }.padding(16).borderPaper()
            }
        }
    }
}
