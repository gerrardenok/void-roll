package com.voidroll.gamenative

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import kotlin.math.sqrt

/**
 * Tells where the sky is and how fast the phone is lifted. The gravity sensor is computed by the
 * system from the gyroscope and the accelerometer; phones without it use the accelerometer alone.
 */
internal class MotionSensors(
    context: Context,
    private val onMotion: (x: Double, y: Double, z: Double, lift: Double, time: Double) -> Unit,
) : SensorEventListener {
  private val manager = context.getSystemService(Context.SENSOR_SERVICE) as SensorManager
  private val accelerometer = manager.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)
  private val gravitySensor = manager.getDefaultSensor(Sensor.TYPE_GRAVITY)
  private val gravity = FloatArray(3)
  private var hasGravity = false
  private var active = false

  val isAvailable: Boolean
    get() = accelerometer != null

  fun start() {
    if (active || accelerometer == null) return
    active = true
    hasGravity = false
    manager.registerListener(this, accelerometer, PERIOD_US)
    gravitySensor?.let { manager.registerListener(this, it, PERIOD_US) }
  }

  fun stop() {
    if (!active) return
    active = false
    manager.unregisterListener(this)
  }

  override fun onSensorChanged(event: SensorEvent) {
    if (event.sensor.type == Sensor.TYPE_GRAVITY) {
      event.values.copyInto(gravity, endIndex = 3)
      hasGravity = true
      return
    }
    val values = event.values
    if (gravitySensor == null) {
      val share = if (hasGravity) SMOOTHING else 1f
      for (i in 0..2) gravity[i] += (values[i] - gravity[i]) * share
      hasGravity = true
    }
    if (!hasGravity) return
    val length = sqrt(gravity.fold(0.0) { sum, v -> sum + v * v })
    if (length < 1) return
    val x = gravity[0] / length
    val y = gravity[1] / length
    val z = gravity[2] / length
    val lift = values[0] * x + values[1] * y + values[2] * z - length
    onMotion(x, y, z, lift, event.timestamp / 1e9)
  }

  override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit

  private companion object {
    const val PERIOD_US = 16_667
    const val SMOOTHING = 0.15f
  }
}
