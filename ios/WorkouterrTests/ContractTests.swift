import Foundation
import Testing

@testable import Workouterr

/// AC-10. The client is written by hand, so these tests compare it with the API's OpenAPI document. A new type, enum or
/// endpoint of the client goes on the lists here.
struct ContractTests {
    let document: [String: Any]

    init() throws {
        let url = try #require(Bundle(for: BundleMarker.self).url(forResource: "workouterr", withExtension: "json"))
        document = try #require(try JSONSerialization.jsonObject(with: Data(contentsOf: url)) as? [String: Any])
    }

    @Test("Answers have the contract's fields")
    func responses() throws {
        try checkResponse(CurrentUser.self)
        try checkResponse(AccountSettings.self)
    }

    @Test("Requests have the contract's fields and limits")
    func requests() throws {
        try checkRequest(TestApp.credentials)
        let email = try #require(try properties(of: "LoginRequest")["email"])
        #expect(email["maxLength"] as? Int == LoginRequest.emailMaxLength)
    }

    @Test("Enums have the contract's values")
    func enums() throws {
        #expect(try values(of: "Language") == Set(Language.allCases.map(\.rawValue)))
        #expect(try values(of: "Theme") == Set(Theme.allCases.map(\.rawValue)))
    }

    @Test("Endpoints are the contract's, with the type each one answers")
    func endpoints() throws {
        try check(.login, request: LoginRequest.self, response: CurrentUser.self)
        try check(.currentUser, response: CurrentUser.self)
        try check(.settings, response: AccountSettings.self)
        try check(.logout)
    }

    @Test("Headers are the contract's")
    func headers() throws {
        let components = try #require(document["components"] as? [String: Any])
        let parameters = try #require(components["parameters"] as? [String: [String: Any]])
        let names = Set(parameters.values.compactMap { $0["name"] as? String })
        #expect(names.isSuperset(of: [ApiHeader.version, ApiHeader.platform]))
    }

    // MARK: - Checks

    /// Reads made-up answers: one with everything, one with only what the document requires (nulls where it allows them),
    /// and one without each required field, which must fail.
    private func checkResponse<Response: Decodable & ContractType>(_ type: Response.Type) throws {
        let name = Response.schemaName
        let fields = Set(Response.CodingKeys.allCases.map(\.stringValue))
        let properties = try properties(of: name)
        let required = try required(of: name)
        #expect(fields.isSubset(of: properties.keys), "\(name) has a field the contract doesn't")

        func decodes(_ answer: [String: Any]) throws -> Bool {
            let data = try JSONSerialization.data(withJSONObject: answer)
            return (try? ApiClient.decoder.decode(Response.self, from: data)) != nil
        }

        let full = try properties.mapValues { try sample($0) }
        #expect(try decodes(full), "\(name) can't read a full answer")

        var least: [String: Any] = [:]
        for field in required {
            let property = try #require(properties[field])
            least[field] = isNullable(property) ? NSNull() : try sample(property)
        }
        #expect(try decodes(least), "\(name) can't read an answer with only the required fields")

        for field in fields.intersection(required) where !isNullable(try #require(properties[field])) {
            var incomplete = full
            incomplete[field] = nil
            #expect(try !decodes(incomplete), "\(name).\(field) is required, but the client reads it as optional")
        }
    }

    private func checkRequest<Request: Encodable & ContractType>(_ request: Request) throws {
        let name = Request.schemaName
        let fields = Set(Request.CodingKeys.allCases.map(\.stringValue))
        #expect(fields.isSubset(of: try properties(of: name).keys), "\(name) has a field the contract doesn't")
        let body = try JSONSerialization.jsonObject(with: ApiClient.encoder.encode(request)) as? [String: Any]
        let sent = try #require(body).keys
        #expect(Set(sent).isSuperset(of: try required(of: name)), "\(name) leaves out a required field")
    }

    private func check(
        _ endpoint: ApiEndpoint, request: (any ContractType.Type)? = nil, response: (any ContractType.Type)? = nil
    ) throws {
        let paths = try #require(document["paths"] as? [String: [String: Any]])
        let operation = try #require(paths[endpoint.path]?[endpoint.method.lowercased()] as? [String: Any])
        #expect(schemaName(in: operation["requestBody"]) == request?.schemaName)
        let responses = try #require(operation["responses"] as? [String: Any])
        #expect(schemaName(in: responses["200"]) == response?.schemaName)
    }

    // MARK: - Reading the document

    private func schema(_ name: String) throws -> [String: Any] {
        let components = try #require(document["components"] as? [String: Any])
        let schemas = try #require(components["schemas"] as? [String: [String: Any]])
        return try #require(schemas[name], "The contract has no \(name)")
    }

    private func properties(of name: String) throws -> [String: [String: Any]] {
        try #require(try schema(name)["properties"] as? [String: [String: Any]])
    }

    private func required(of name: String) throws -> Set<String> {
        Set(try schema(name)["required"] as? [String] ?? [])
    }

    private func values(of name: String) throws -> Set<String> {
        Set(try #require(try schema(name)["enum"] as? [String]))
    }

    private func schemaName(in body: Any?) -> String? {
        let content = (body as? [String: Any])?["content"] as? [String: [String: Any]]
        let reference = (content?["application/json"]?["schema"] as? [String: Any])?["$ref"] as? String
        return reference?.split(separator: "/").last.map(String.init)
    }

    private func types(of property: [String: Any]) -> [String] {
        property["type"] as? [String] ?? (property["type"] as? String).map { [$0] } ?? []
    }

    private func isNullable(_ property: [String: Any]) -> Bool {
        let options = property["oneOf"] as? [[String: Any]] ?? []
        return types(of: property).contains("null") || options.contains { types(of: $0) == ["null"] }
    }

    /// A value that the property's schema allows.
    private func sample(_ property: [String: Any]) throws -> Any {
        if let reference = property["$ref"] as? String {
            let name = String(try #require(reference.split(separator: "/").last))
            if let value = (try schema(name)["enum"] as? [String])?.first { return value }
            return try properties(of: name).mapValues { try sample($0) }
        }
        if let options = property["oneOf"] as? [[String: Any]] {
            return try sample(try #require(options.first { types(of: $0) != ["null"] }))
        }
        switch types(of: property).first(where: { $0 != "null" }) {
        case "string": return property["format"] as? String == "uuid" ? UUID().uuidString : "2026-12-28"
        case "integer", "number": return 1
        case "boolean": return true
        case "array": return []
        case let type:
            Issue.record("No sample for \(type ?? "a property without a type")")
            return NSNull()
        }
    }
}

private final class BundleMarker {}
