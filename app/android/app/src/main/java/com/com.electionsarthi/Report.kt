package com.electionsarthi

import android.content.Intent
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Typeface
import android.graphics.pdf.PdfDocument
import android.text.Layout
import android.text.StaticLayout
import android.text.TextPaint
import androidx.core.content.FileProvider
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.bridge.ReadableMap
import java.io.File
import java.util.concurrent.Executors

/** shared/report.ts ka text A4 PDF me chhapta hai. Android ka apna text engine Hindi ki matra sahi jodta hai. */
class Report(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {
  private val work = Executors.newSingleThreadExecutor()

  override fun getName() = "Report"

  @ReactMethod
  fun pdf(d: ReadableMap, p: Promise) {
    work.execute {
      try {
        val file = File(File(ctx.cacheDir, "reports").apply { mkdirs() }, d.getString("file")!!)
        Sheet().run {
          text(d.getString("title")!!, 22f, INK, bold = true, gap = 6f)
          text(d.getString("sub")!!, 12f, DIM, gap = 18f)
          val tables = d.getArray("tables")!!
          for (i in 0 until tables.size()) table(tables.getMap(i)!!)
          text(d.getString("foot")!!, 10f, DIM)
          save(file)
        }
        p.resolve(file.path)
      } catch (e: Exception) {
        p.reject("failed", e)
      }
    }
  }

  @ReactMethod
  fun share(path: String, p: Promise) {
    try {
      // Provider react-native-blob-util ka hai, cache folder usme pehle se khula hai
      val uri = FileProvider.getUriForFile(ctx, "${ctx.packageName}.provider", File(path))
      val send = Intent(Intent.ACTION_SEND).setType("application/pdf").putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      ctx.startActivity(Intent.createChooser(send, null).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      p.resolve(null)
    } catch (e: Exception) {
      p.reject("failed", e)
    }
  }
}

private val INK = Color.rgb(1, 31, 103)
private val DIM = Color.rgb(85, 96, 122)
private const val W = 595 // A4, 72 dpi
private const val H = 842
private const val M = 40f
private const val NUM = 78f // ginti wale khaane ki chaudai

private class Sheet {
  private val doc = PdfDocument()
  private var page = next()
  private var y = M

  private fun next() = doc.startPage(PdfDocument.PageInfo.Builder(W, H, doc.pages.size + 1).create())

  private fun room(h: Float): Boolean {
    if (y + h <= H - M) return true
    doc.finishPage(page)
    page = next()
    y = M
    return false
  }

  private fun layout(s: String, size: Float, color: Int, bold: Boolean, width: Float, right: Boolean = false): StaticLayout {
    val paint = TextPaint(Paint.ANTI_ALIAS_FLAG)
    paint.textSize = size
    paint.color = color
    if (bold) paint.typeface = Typeface.DEFAULT_BOLD
    return StaticLayout.Builder.obtain(s, 0, s.length, paint, width.toInt())
      .setAlignment(if (right) Layout.Alignment.ALIGN_OPPOSITE else Layout.Alignment.ALIGN_NORMAL).build()
  }

  private fun put(l: StaticLayout, x: Float, top: Float) = page.canvas.run {
    save()
    translate(x, top)
    l.draw(this)
    restore()
  }

  fun text(s: String, size: Float, color: Int, bold: Boolean = false, gap: Float = 0f) {
    val l = layout(s, size, color, bold, W - 2 * M)
    room(l.height.toFloat())
    put(l, M, y)
    y += l.height + gap
  }

  private fun row(cells: ReadableArray, head: ReadableArray?) {
    val n = cells.size() - 1
    val first = W - 2 * M - n * NUM
    val ls = (0..n).map { layout(cells.getString(it)!!, 12f, if (head == null) Color.WHITE else Color.BLACK, head == null, if (it == 0) first - 12 else NUM - 12, it > 0) }
    val h = ls.maxOf { it.height } + 12f
    if (!room(h) && head != null) row(head, null) // naye panne par sheershak dobara
    if (head == null) page.canvas.drawRect(M, y, W - M, y + h, Paint().apply { color = INK })
    ls.forEachIndexed { i, l -> put(l, (if (i == 0) M else M + first + (i - 1) * NUM) + 6, y + 6) }
    y += h
    page.canvas.drawLine(M, y, W - M, y, Paint().apply { color = Color.LTGRAY; strokeWidth = 0.5f })
  }

  fun table(t: ReadableMap) {
    val head = t.getArray("head")!!
    val rows = t.getArray("rows")!!
    room(70f) // sheershak panne ke ant me akela na chhoote
    row(head, null)
    for (i in 0 until rows.size()) row(rows.getArray(i)!!, head)
    y += 18
  }

  fun save(f: File) {
    doc.finishPage(page)
    f.outputStream().use { doc.writeTo(it) }
    doc.close()
  }
}
