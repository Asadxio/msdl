import CommonCrypto
import ExpoModulesCore
import Foundation

public class SuffahPinKdfModule: Module {
  public func definition() -> ModuleDefinition {
    Name("SuffahPinKdf")

    AsyncFunction("derivePbkdf2Sha256Async") {
      (password: String, saltHex: String, iterations: Int, keyBytes: Int, promise: Promise) in
      DispatchQueue.global(qos: .userInitiated).async {
        do {
          let hex = try derivePbkdf2Sha256Hex(
            password: password,
            saltHex: saltHex,
            iterations: iterations,
            keyBytes: keyBytes
          )
          promise.resolve(hex)
        } catch {
          promise.reject("E_PBKDF2_FAILED", error.localizedDescription)
        }
      }
    }
  }
}

private func derivePbkdf2Sha256Hex(
  password: String,
  saltHex: String,
  iterations: Int,
  keyBytes: Int
) throws -> String {
  guard iterations >= 1 && iterations <= 1_000_000 else {
    throw NSError(domain: "SuffahPinKdf", code: 1, userInfo: [NSLocalizedDescriptionKey: "Invalid iteration count"])
  }
  guard keyBytes >= 1 && keyBytes <= 512 else {
    throw NSError(domain: "SuffahPinKdf", code: 2, userInfo: [NSLocalizedDescriptionKey: "Invalid key length"])
  }

  let saltBytes = try decodeHex(saltHex)
  var passwordBytes = Array(password.utf8)
  var derivedKey = [UInt8](repeating: 0, count: keyBytes)
  defer {
    passwordBytes.resetBytes(in: 0..<passwordBytes.count)
    derivedKey.resetBytes(in: 0..<derivedKey.count)
  }

  let status = passwordBytes.withUnsafeBytes { passRaw in
    saltBytes.withUnsafeBytes { saltRaw in
      let passPtr = passRaw.bindMemory(to: Int8.self).baseAddress
      let saltPtr = saltRaw.bindMemory(to: UInt8.self).baseAddress
      return CCKeyDerivationPBKDF(
        CCPBKDFAlgorithm(kCCPBKDF2),
        passPtr,
        passwordBytes.count,
        saltPtr,
        saltBytes.count,
        CCPseudoRandomAlgorithm(kCCPRFHmacAlgSHA256),
        UInt32(iterations),
        &derivedKey,
        keyBytes
      )
    }
  }

  guard status == kCCSuccess else {
    throw NSError(domain: "SuffahPinKdf", code: Int(status), userInfo: [NSLocalizedDescriptionKey: "CCKeyDerivationPBKDF failed"])
  }

  return derivedKey.map { String(format: "%02x", $0) }.joined()
}

private func decodeHex(_ hex: String) throws -> [UInt8] {
  let clean = hex.trimmingCharacters(in: .whitespacesAndNewlines)
  guard !clean.isEmpty && clean.count % 2 == 0 else {
    throw NSError(domain: "SuffahPinKdf", code: 3, userInfo: [NSLocalizedDescriptionKey: "Invalid hex salt length"])
  }
  var bytes = [UInt8]()
  bytes.reserveCapacity(clean.count / 2)
  var idx = clean.startIndex
  while idx < clean.endIndex {
    let nextIdx = clean.index(idx, offsetBy: 2)
    guard let byte = UInt8(clean[idx..<nextIdx], radix: 16) else {
      throw NSError(domain: "SuffahPinKdf", code: 4, userInfo: [NSLocalizedDescriptionKey: "Invalid hex salt character"])
    }
    bytes.append(byte)
    idx = nextIdx
  }
  return bytes
}
