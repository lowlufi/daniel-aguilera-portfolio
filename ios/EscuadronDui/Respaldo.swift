import Foundation

/// A copy of the game's localStorage kept in Application Support. The system can
/// purge a web view's storage when the device runs low on space; this file is
/// what brings the saved game back. It stays on the device (and in its backups).
enum Respaldo {
    private static let limite = 2 * 1024 * 1024

    private static var archivo: URL? {
        guard let carpeta = try? FileManager.default.url(
            for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true
        ) else { return nil }
        return carpeta.appendingPathComponent("respaldo-partida.json")
    }

    static func guardar(_ datos: [String: String]) {
        guard let archivo,
              let json = try? JSONSerialization.data(withJSONObject: datos, options: []),
              json.count <= limite
        else { return }
        try? json.write(to: archivo, options: .atomic)
    }

    /// The backup as a JavaScript object literal, or `null`.
    static func comoJavaScript() -> String {
        guard let archivo,
              let json = try? Data(contentsOf: archivo),
              json.count <= limite,
              (try? JSONSerialization.jsonObject(with: json)) is [String: String],
              let texto = String(data: json, encoding: .utf8)
        else { return "null" }
        // Valid JSON is a valid JS expression except for these two separators in old engines.
        return texto
            .replacingOccurrences(of: "\u{2028}", with: "\\u2028")
            .replacingOccurrences(of: "\u{2029}", with: "\\u2029")
    }
}
