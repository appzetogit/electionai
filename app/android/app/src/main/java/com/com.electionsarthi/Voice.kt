package com.electionsarthi

import android.content.Context
import android.content.Intent
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.view.WindowManager
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import java.util.Locale
import java.util.concurrent.Executors
import org.json.JSONObject
import org.vosk.Model
import org.vosk.Recognizer
import org.vosk.android.SpeechService
import org.vosk.android.StorageService

/**
 * Election AI ki awaaz. Ek waqt me ek hi kaam: bolna ya sunna. Naya kaam purane ko rok deta hai, aur ruka hua kaam null lautata hai.
 * Internet ho to Google sunta hai; na ho, ya Google fail ho jaye, to APK ke andar ka Vosk (sirf Hindi).
 */
class Voice(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {
  // Neeche ki saari halat sirf main thread par badalti hai. model sirf work thread par.
  private val ui = Handler(Looper.getMainLooper())
  private val work = Executors.newSingleThreadExecutor()
  private var turn = 0
  private var waiting: Promise? = null
  private var cleanup: (() -> Unit)? = null
  private var tts: TextToSpeech? = null
  private val ttsWaiting = mutableListOf<(TextToSpeech?) -> Unit>()
  private var skipGoogleUntil = 0L
  private var model: Model? = null
  private var phrases = "[]"

  override fun getName() = "Voice"

  private fun halt() {
    turn++
    cleanup.also { cleanup = null }?.invoke()
    waiting.also { waiting = null }?.resolve(null)
  }

  private fun begin(p: Promise): Int {
    halt()
    waiting = p
    return turn
  }

  private fun finish(my: Int, act: (Promise) -> Unit) {
    if (my != turn) return
    val p = waiting ?: return
    waiting = null
    halt()
    act(p)
  }

  /** Call khuli: screen jagi rahe, aur offline model pehle se taiyaar rahe. phrases: shared/speech.ts ka grammar() */
  @ReactMethod
  fun open(phrases: String, p: Promise) {
    ui.post {
      this.phrases = phrases
      ctx.currentActivity?.window?.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
      withTts {}
      p.resolve(null)
    }
    // Internet ho to sirf file nikaal kar rakho: model khulte hi ~300MB RAM leta hai
    work.execute { runCatching { if (online()) unpack() else load() } }
  }

  @ReactMethod
  fun close(p: Promise) {
    ui.post {
      shut()
      p.resolve(null)
    }
  }

  @ReactMethod
  fun stop(p: Promise) {
    ui.post {
      halt()
      p.resolve(null)
    }
  }

  override fun invalidate() {
    ui.post { shut() }
    super.invalidate()
  }

  private fun shut() {
    halt()
    ctx.currentActivity?.window?.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    tts?.shutdown()
    tts = null
    work.execute {
      model?.close()
      model = null
    }
  }

  // ---- Bolna

  private fun withTts(go: (TextToSpeech?) -> Unit) {
    tts?.let { return go(it) }
    ttsWaiting += go
    if (ttsWaiting.size > 1) return
    var t: TextToSpeech? = null
    t = TextToSpeech(ctx) { status ->
      ui.post {
        tts = t.takeIf { status == TextToSpeech.SUCCESS }
        val all = ttsWaiting.toList()
        ttsWaiting.clear()
        all.forEach { it(tts) }
      }
    }
  }

  /** Reject "no_voice": phone me is bhasha ki awaaz nahi hai */
  @ReactMethod
  fun speak(text: String, lang: String, p: Promise) {
    ui.post {
      val my = begin(p)
      withTts { t ->
        if (my != turn) return@withTts
        val want = Locale.Builder().setLanguage(if (lang == "en") "en" else "hi").setRegion("IN").build()
        if (t == null || t.setLanguage(want) < TextToSpeech.LANG_AVAILABLE) return@withTts finish(my) { it.reject("no_voice", "Awaaz nahi mili") }
        // Default awaaz internet wali ho aur internet na ho, to phone me rakhi hui awaaz lo
        if (t.voice?.isNetworkConnectionRequired == true && !online())
          t.voices?.firstOrNull { it.locale.language == want.language && !it.isNetworkConnectionRequired && TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED !in it.features }?.let { t.voice = it }
        cleanup = { t.stop() }
        t.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
          override fun onStart(id: String?) {}
          override fun onDone(id: String?) = over(id)
          @Deprecated("Deprecated in Java") override fun onError(id: String?) = over(id)
          override fun onError(id: String?, code: Int) = over(id)
          fun over(id: String?) {
            // Turant mic kholne par aakhri shabd kat jata hai
            if (id == "$my") ui.postDelayed({ finish(my) { it.resolve(null) } }, 350)
          }
        })
        val said = text.take(TextToSpeech.getMaxSpeechInputLength() - 1)
        // Mic band hone ke baad speaker poora khulne me pal bhar lagta hai: pehle thoda sannata, warna pehla shabd kat jata hai
        t.playSilentUtterance(300, TextToSpeech.QUEUE_FLUSH, null)
        if (t.speak(said, TextToSpeech.QUEUE_ADD, null, "$my") != TextToSpeech.SUCCESS) return@withTts finish(my) { it.reject("no_voice", "Bol nahi paya") }
        // Kuch phones ka engine "bol chuka" batata hi nahi. Tab call atki na rahe.
        ui.postDelayed({ finish(my) { it.resolve(null) } }, 15_000L + said.length * 150L)
      }
    }
  }

  /** Phone ki setting jahan se Hindi awaaz download hoti hai */
  @ReactMethod
  fun installVoice(p: Promise) {
    try {
      ctx.startActivity(Intent(TextToSpeech.Engine.ACTION_INSTALL_TTS_DATA).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      p.resolve(null)
    } catch (e: Exception) {
      p.reject("unsupported", e)
    }
  }

  // ---- Sunna

  /** { text, offline }. text khaali = kuch suna nahi. Reject "mic": mic nahi khula, "unsupported": sunne wala koi engine nahi */
  @ReactMethod
  fun listen(lang: String, p: Promise) {
    ui.post {
      val my = begin(p)
      if (online() && SystemClock.elapsedRealtime() > skipGoogleUntil && SpeechRecognizer.isRecognitionAvailable(ctx)) google(my, lang) else vosk(my)
    }
  }

  /** Mic sach me khul gaya. Isse pehle "boliye" dikhaya to user ka pehla shabd kat jata hai. */
  private fun ready(my: Int) {
    android.util.Log.i("VT", "ready")
    if (my == turn) ctx.emitDeviceEvent("voiceReady")
  }

  private fun heard(my: Int, text: String, offline: Boolean) = finish(my) {
    android.util.Log.i("VT", "heard [$text] offline=$offline")
    it.resolve(Arguments.createMap().apply {
      putString("text", text.replace("[unk]", " ").trim())
      putBoolean("offline", offline)
    })
  }

  private fun google(my: Int, lang: String) {
    val r = SpeechRecognizer.createSpeechRecognizer(ctx)
    cleanup = { r.destroy() }
    var soFar = ""
    fun add(b: Bundle?) { soFar = "$soFar ${b?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull() ?: ""}".trim() }
    r.setRecognitionListener(object : RecognitionListener {
      override fun onResults(b: Bundle?) { android.util.Log.i("VT", "results " + b);
        add(b)
        heard(my, soFar, false)
      }
      override fun onSegmentResults(b: Bundle) { android.util.Log.i("VT", "segment " + b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)); add(b) }
      override fun onEndOfSegmentedSession() { android.util.Log.i("VT", "endSession"); heard(my, soFar, false) }
      override fun onError(code: Int) { android.util.Log.i("VT", "error " + code);
        if (my != turn) return
        if (soFar.isNotEmpty() || code == SpeechRecognizer.ERROR_NO_MATCH || code == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) return heard(my, soFar, false)
        // Agle ek minute seedha offline: warna har sawal ka pehla hissa Google ke fail hone me kho jata hai
        skipGoogleUntil = SystemClock.elapsedRealtime() + 60_000
        cleanup = null
        r.destroy()
        vosk(my)
      }
      override fun onReadyForSpeech(b: Bundle?) = ready(my)
      override fun onBeginningOfSpeech() { android.util.Log.i("VT", "begin") }
      override fun onRmsChanged(v: Float) {}
      override fun onBufferReceived(b: ByteArray?) {}
      override fun onEndOfSpeech() { android.util.Log.i("VT", "endSpeech") }
      override fun onPartialResults(b: Bundle?) {}
      override fun onEvent(type: Int, b: Bundle?) {}
    })
    val ask = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
      .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
      .putExtra(RecognizerIntent.EXTRA_LANGUAGE, if (lang == "en") "en-IN" else "hi-IN")
      .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
    val cfg = runCatching { java.io.File(ctx.getExternalFilesDir(null), "cfg").readText().trim() }.getOrDefault("none")
    android.util.Log.i("VT", "cfg $cfg")
    val A = RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS
    if (cfg == "int") ask.putExtra(A, 1500).putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 1500)
    if (cfg == "seg") ask.putExtra(A, 1300).putExtra(RecognizerIntent.EXTRA_SEGMENTED_SESSION, A)
    r.startListening(ask)
    ui.postDelayed({ heard(my, soFar, false) }, 25_000)
  }

  private fun vosk(my: Int) {
    work.execute {
      val m = try {
        load()
      } catch (e: Throwable) { // library hi na khule to Error aata hai, Exception nahi
        ui.post { finish(my) { it.reject("unsupported", e) } }
        return@execute
      }
      ui.post {
        if (my != turn) return@post
        try {
          val rec = Recognizer(m, 16000f, phrases)
          val s = try { SpeechService(rec, 16000f) } catch (e: Exception) { rec.close(); throw e }
          cleanup = {
            s.stop()
            s.shutdown()
            rec.close()
          }
          // second: shuru ka sannata, bolne ke baad ka sannata, sabse lambi baat
          rec.setEndpointerDelays(6f, 1.2f, 15f)
          var soFar = ""
          s.startListening(object : org.vosk.android.RecognitionListener {
            override fun onPartialResult(h: String) { soFar = JSONObject(h).optString("partial") }
            override fun onResult(h: String) = heard(my, JSONObject(h).optString("text"), true)
            override fun onFinalResult(h: String) = heard(my, JSONObject(h).optString("text"), true)
            override fun onError(e: Exception) = finish(my) { it.reject("mic", e) }
            override fun onTimeout() = heard(my, soFar, true)
          }, 15_000)
          ready(my)
        } catch (e: Exception) {
          finish(my) { it.reject("mic", e) }
        }
      }
    }
  }

  /** Vosk asli file maangta hai, APK ke andar se nahi padh sakta. Pehli baar nikaalta hai, phir uuid milne par wahi chalti hai. */
  private fun unpack(): String = StorageService.sync(ctx, "model-hi", "model")

  private fun load(): Model = model ?: Model(unpack()).also { model = it }

  private fun online(): Boolean {
    val c = ctx.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
    return c.getNetworkCapabilities(c.activeNetwork)?.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) == true
  }
}
