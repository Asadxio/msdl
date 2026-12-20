package expo.modules.suffahpinkdf

import android.os.Build
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import javax.crypto.Mac
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.PBEKeySpec
import javax.crypto.spec.SecretKeySpec

class SuffahPinKdfModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("SuffahPinKdf")

    AsyncFunction("derivePbkdf2Sha256Async") { password: String, saltHex: String, iterations: Int, keyBytes: Int ->
      derivePbkdf2Sha256Hex(password, saltHex, iterations, keyBytes)
    }.runOnQueue(Queues.DEFAULT)
  }

  private fun derivePbkdf2Sha256Hex(
    password: String,
    saltHex: String,
    iterations: Int,
    keyBytes: Int
  ): String {
    require(iterations in 1..1_000_000) { "Invalid PBKDF2 iteration count" }
    require(keyBytes in 1..512) { "Invalid PBKDF2 derived key length" }

    val saltBytes = decodeHex(saltHex)

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && password.all { it.code in 0..0x7f }) {
      val chars = password.toCharArray()
      val spec = PBEKeySpec(chars, saltBytes, iterations, keyBytes * 8)
      var raw: ByteArray? = null
      try {
        val skf = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256")
        raw = skf.generateSecret(spec).encoded
        return toLowerHex(raw, keyBytes)
      } finally {
        spec.clearPassword()
        chars.fill('\u0000')
        raw?.fill(0)
        saltBytes.fill(0)
      }
    }

    val passwordBytes = password.toByteArray(Charsets.UTF_8)
    val hLen = 32
    val blockCount = (keyBytes + hLen - 1) / hLen
    val dk = ByteArray(blockCount * hLen)
    val u = ByteArray(hLen)
    val t = ByteArray(hLen)

    try {
      val mac = Mac.getInstance("HmacSHA256")
      mac.init(SecretKeySpec(passwordBytes, "HmacSHA256"))

      val intBlock = ByteArray(4)
      for (blockIndex in 1..blockCount) {
        intBlock[0] = ((blockIndex ushr 24) and 0xff).toByte()
        intBlock[1] = ((blockIndex ushr 16) and 0xff).toByte()
        intBlock[2] = ((blockIndex ushr 8) and 0xff).toByte()
        intBlock[3] = (blockIndex and 0xff).toByte()

        mac.reset()
        mac.update(saltBytes)
        mac.update(intBlock)
        mac.doFinal(u, 0)
        System.arraycopy(u, 0, t, 0, hLen)

        for (iter in 2..iterations) {
          mac.update(u)
          mac.doFinal(u, 0)
          for (k in 0 until hLen) {
            t[k] = (t[k].toInt() xor u[k].toInt()).toByte()
          }
        }

        System.arraycopy(t, 0, dk, (blockIndex - 1) * hLen, hLen)
      }

      return toLowerHex(dk, keyBytes)
    } finally {
      passwordBytes.fill(0)
      saltBytes.fill(0)
      u.fill(0)
      t.fill(0)
      dk.fill(0)
    }
  }

  private fun toLowerHex(bytes: ByteArray, length: Int): String {
    val hexChars = CharArray(length * 2)
    val digits = "0123456789abcdef"
    for (i in 0 until length) {
      val v = bytes[i].toInt() and 0xff
      hexChars[i * 2] = digits[v ushr 4]
      hexChars[i * 2 + 1] = digits[v and 0x0f]
    }
    return String(hexChars)
  }

  private fun decodeHex(hex: String): ByteArray {
    val clean = hex.trim()
    require(clean.isNotEmpty() && clean.length % 2 == 0) { "Invalid hex salt length" }
    val out = ByteArray(clean.length / 2)
    for (i in out.indices) {
      val hi = Character.digit(clean[i * 2], 16)
      val lo = Character.digit(clean[i * 2 + 1], 16)
      require(hi >= 0 && lo >= 0) { "Invalid hex salt character" }
      out[i] = ((hi shl 4) or lo).toByte()
    }
    return out
  }
}
