import Foundation
import Synchronization

@testable import Workouterr

/// Stands in for the API: answers the requests of the clients made from it, and keeps them for the test to look at.
/// Tests run side by side, so each server has an ID, which its clients' requests carry in a header.
nonisolated final class StubServer: Sendable {
    struct Request {
        var method: String
        var path: String
        var headers: [String: String]
        var body: Data
    }

    enum Answer {
        case json(Int, String)
        case noConnection
    }

    private struct State {
        var answers: [String: Answer] = [:]
        var requests: [Request] = []
    }

    static let idHeader = "X-Stub-Server"
    private static let servers = Mutex<[String: StubServer]>([:])

    let id = UUID().uuidString
    private let state = Mutex(State())

    init() {
        Self.servers.withLock { $0[id] = self }
    }

    static func server(for request: URLRequest) -> StubServer? {
        guard let id = request.value(forHTTPHeaderField: idHeader) else { return nil }
        return servers.withLock { $0[id] }
    }

    var requests: [Request] {
        state.withLock { $0.requests }
    }

    func requests(to endpoint: ApiEndpoint) -> [Request] {
        requests.filter { $0.path == endpoint.path && $0.method == endpoint.method }
    }

    func answer(_ endpoint: ApiEndpoint, _ answer: Answer) {
        state.withLock { $0.answers[endpoint.path] = answer }
    }

    fileprivate func receive(_ request: Request) -> Answer {
        state.withLock {
            $0.requests.append(request)
            return $0.answers[request.path] ?? .json(500, "{}")
        }
    }

    @MainActor
    func client(baseUrl: String = "https://workouterr.test") -> ApiClient {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.protocolClasses = [StubProtocol.self]
        configuration.httpAdditionalHeaders = [Self.idHeader: id]
        return ApiClient(baseUrl: URL(string: baseUrl)!, version: "1.2.3", configuration: configuration)
    }
}

/// `URLSession` hands every request to this class instead of the network.
nonisolated final class StubProtocol: URLProtocol, @unchecked Sendable {
    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func stopLoading() {}

    override func startLoading() {
        guard let server = StubServer.server(for: request), let url = request.url else {
            client?.urlProtocol(self, didFailWithError: URLError(.badURL))
            return
        }
        let received = StubServer.Request(
            method: request.httpMethod ?? "", path: url.path(), headers: request.allHTTPHeaderFields ?? [:],
            body: Self.body(of: request))
        switch server.receive(received) {
        case .noConnection:
            client?.urlProtocol(self, didFailWithError: URLError(.notConnectedToInternet))
        case .json(let status, let text):
            let response = HTTPURLResponse(url: url, statusCode: status, httpVersion: nil, headerFields: nil)!
            client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
            client?.urlProtocol(self, didLoad: Data(text.utf8))
            client?.urlProtocolDidFinishLoading(self)
        }
    }

    // URLSession turns a request's body into a stream before a URLProtocol sees it.
    private static func body(of request: URLRequest) -> Data {
        guard let stream = request.httpBodyStream else { return request.httpBody ?? Data() }
        stream.open()
        defer { stream.close() }
        var body = Data()
        var buffer = [UInt8](repeating: 0, count: 4096)
        while case let count = stream.read(&buffer, maxLength: buffer.count), count > 0 {
            body.append(contentsOf: buffer[..<count])
        }
        return body
    }
}
