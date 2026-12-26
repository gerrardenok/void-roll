package com.voidroll.gamenative

import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.view.WindowManager
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.LifecycleEventListener
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.UiThreadUtil
import com.facebook.react.modules.core.DefaultHardwareBackBtnHandler
import com.google.android.gms.games.PlayGames
import com.google.android.gms.games.PlayGamesSdk
import java.util.UUID

class GameDeviceModule(private val context: ReactApplicationContext) :
    NativeGameDeviceSpec(context), LifecycleEventListener {
  private val sensors =
      MotionSensors(context) { x, y, z, lift, time ->
        emitOnMotion(
            Arguments.createMap().apply {
              putDouble("x", x)
              putDouble("y", y)
              putDouble("z", z)
              putDouble("lift", lift)
              putDouble("time", time)
            }
        )
      }
  // Read and written on the UI thread only, where the lifecycle events come.
  private var motionWanted = false
  private var visible = true
  private var gamesReady = false

  init {
    context.addLifecycleEventListener(this)
  }

  override fun getName() = NAME

  override fun isMotionAvailable() = sensors.isAvailable

  override fun startMotion() = setMotionWanted(true)

  override fun stopMotion() = setMotionWanted(false)

  private fun setMotionWanted(wanted: Boolean) {
    UiThreadUtil.runOnUiThread {
      motionWanted = wanted
      updateSensors()
    }
  }

  private fun setVisible(value: Boolean) {
    visible = value
    updateSensors()
  }

  private fun updateSensors() = if (motionWanted && visible) sensors.start() else sensors.stop()

  override fun onHostResume() = setVisible(true)

  override fun onHostPause() = setVisible(false)

  override fun onHostDestroy() = setVisible(false)

  override fun invalidate() {
    context.removeLifecycleEventListener(this)
    stopMotion()
    super.invalidate()
  }

  override fun createUuid(): String = UUID.randomUUID().toString()

  override fun haptic(strength: Double) {
    val vibrator = vibrator()
    if (!vibrator.hasVibrator()) return
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      // Tuned by the maker of the phone, unlike a plain buzz of some milliseconds.
      val effect =
          when {
            strength >= 2 -> VibrationEffect.EFFECT_HEAVY_CLICK
            strength >= 1 -> VibrationEffect.EFFECT_CLICK
            else -> VibrationEffect.EFFECT_TICK
          }
      vibrator.vibrate(VibrationEffect.createPredefined(effect))
      return
    }
    val (duration, amplitude) =
        when {
          strength >= 2 -> 60L to 255
          strength >= 1 -> 22L to 170
          else -> 9L to 90
        }
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      vibrator.vibrate(VibrationEffect.createOneShot(duration, amplitude))
    } else {
      @Suppress("DEPRECATION") vibrator.vibrate(duration)
    }
  }

  private fun vibrator(): Vibrator =
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        (context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager)
            .defaultVibrator
      } else {
        @Suppress("DEPRECATION")
        context.getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
      }

  /** Leaves like the back button of the phone does. */
  override fun exitApp() {
    val activity = context.currentActivity ?: return
    UiThreadUtil.runOnUiThread {
      if (activity is DefaultHardwareBackBtnHandler) activity.invokeDefaultOnBackPressed()
      else activity.finish()
    }
  }

  override fun setKeepAwake(enabled: Boolean) {
    val activity = context.currentActivity ?: return
    activity.runOnUiThread {
      val flag = WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
      if (enabled) activity.window.addFlags(flag) else activity.window.clearFlags(flag)
    }
  }

  /** The id comes from the build; without it Play Games cannot work and is not offered. */
  override fun isGameAccountAvailable(): Boolean {
    val info =
        context.packageManager.getApplicationInfo(context.packageName, PackageManager.GET_META_DATA)
    val id = info.metaData?.get(GAMES_APP_ID)?.toString()?.trim()
    return !id.isNullOrEmpty() && id != "0"
  }

  override fun signInToGameAccount(promise: Promise) {
    val activity = context.currentActivity
    if (activity == null || !isGameAccountAvailable()) {
      promise.reject(ERROR, "Play Games is not available")
      return
    }
    if (!gamesReady) {
      PlayGamesSdk.initialize(context)
      gamesReady = true
    }
    PlayGames.getGamesSignInClient(activity).signIn().addOnCompleteListener { signIn ->
      if (!signIn.isSuccessful || !signIn.result.isAuthenticated) {
        promise.reject(ERROR, "Play Games sign-in was cancelled", signIn.exception)
        return@addOnCompleteListener
      }
      PlayGames.getPlayersClient(activity)
          .currentPlayer
          .addOnSuccessListener { promise.resolve(it.displayName) }
          .addOnFailureListener { promise.reject(ERROR, it.message, it) }
    }
  }

  companion object {
    const val NAME = "VoidRollGameDevice"
    private const val ERROR = "E_GAME_ACCOUNT"
    private const val GAMES_APP_ID = "com.google.android.gms.games.APP_ID"
  }
}
