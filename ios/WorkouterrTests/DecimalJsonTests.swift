import Foundation
import Testing

@testable import Workouterr

struct DecimalJsonTests {
    @Test("AC-11: every weight from 0.00 to 1000.00 goes through the JSON unchanged")
    func everyWeight() throws {
        let weights = (0...100_000).map { Decimal(sign: .plus, exponent: -2, significand: Decimal($0)) }
        let texts = (0...100_000).map { hundredths in
            let digits = String(hundredths % 100 + 100).dropFirst()
            return "\(hundredths / 100).\(digits)"
        }

        let read = try ApiClient.decoder.decode([Decimal].self, from: Data("[\(texts.joined(separator: ","))]".utf8))
        #expect(read == weights)

        let written = try ApiClient.encoder.encode(read)
        #expect(try ApiClient.decoder.decode([Decimal].self, from: written) == weights)
        // The text itself: 82.55, never 82.5499999.
        let writtenTexts = String(decoding: written, as: UTF8.self).dropFirst().dropLast().split(separator: ",")
        #expect(writtenTexts.count == weights.count)
        #expect(writtenTexts.allSatisfy { ($0.split(separator: ".").dropFirst().first?.count ?? 0) <= 2 })
    }
}
