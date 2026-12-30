package com.electionsarthi

import android.os.Build
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.uimanager.ViewManager
import java.io.FileNotFoundException
import java.nio.ByteBuffer
import java.security.MessageDigest
import java.util.concurrent.Executors
import javax.crypto.Cipher
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.PBEKeySpec
import javax.crypto.spec.SecretKeySpec

/** Bina internet login: APK ke andar band voter list me se sirf wahi record kholta hai jiski chaabi di gayi. Format: backend/src/vault.ts */
class Vault(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {
  private val work = Executors.newSingleThreadExecutor()

  override fun getName() = "Vault"

  private fun asset(name: String) = ctx.assets.open("offline/$name").use { it.readBytes() }

  /** Har secret ke liye mile record (JSON). Reject "unsupported": Android 7 ya purana, ya APK me list nahi */
  @ReactMethod
  fun unlock(secrets: ReadableArray, p: Promise) {
    val keys = secrets.toArrayList().map { it.toString() }
    work.execute {
      try {
        if (Build.VERSION.SDK_INT < 26) return@execute p.reject("unsupported", "Android 8 chahiye")
        val file = asset("voters.bin")
        val b = ByteBuffer.wrap(file)
        val iterations = b.getInt(4)
        val count = b.getInt(8)
        val salt = file.copyOfRange(12, 28)
        val out = Arguments.createArray()
        for (k in keys) {
          val dk = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(PBEKeySpec(k.toCharArray(), salt, iterations, 256)).encoded
          val tag = part("tag", dk).copyOf(16)
          val at = (0 until count).map { 28 + it * 24 }.firstOrNull { i -> (0 until 16).all { file[i + it] == tag[it] } } ?: continue
          val c = Cipher.getInstance("AES/GCM/NoPadding")
          c.init(Cipher.DECRYPT_MODE, SecretKeySpec(part("key", dk), "AES"), GCMParameterSpec(128, ByteArray(12)))
          out.pushString(String(c.doFinal(file, b.getInt(at + 16), b.getInt(at + 20)), Charsets.UTF_8))
        }
        p.resolve(out)
      } catch (e: FileNotFoundException) {
        p.reject("unsupported", e)
      } catch (e: Exception) {
        p.reject("failed", e)
      }
    }
  }

  /** Booth, FAQ, AI model. Isme kisi voter ka naam nahi hota */
  @ReactMethod
  fun ward(no: Int, p: Promise) = work.execute {
    try {
      p.resolve(String(asset("ward-$no.json"), Charsets.UTF_8))
    } catch (e: Exception) {
      p.reject("unsupported", e)
    }
  }

  private fun part(label: String, dk: ByteArray) = MessageDigest.getInstance("SHA-256").run {
    update(label.toByteArray())
    digest(dk)
  }
}

/** App ke apne native hisse */
class SarthiPackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> = listOf(Vault(reactContext), Voice(reactContext), Report(reactContext))
  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}
