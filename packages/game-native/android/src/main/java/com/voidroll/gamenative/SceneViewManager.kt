package com.voidroll.gamenative

import android.content.Context
import android.view.Surface
import android.view.SurfaceHolder
import android.view.SurfaceView
import com.facebook.react.uimanager.SimpleViewManager
import com.facebook.react.uimanager.ThemedReactContext

/** The window of the 3D scene, see cpp/gpu/SceneHost.h. There is only one at a time. */
class SceneSurface(context: Context) : SurfaceView(context), SurfaceHolder.Callback {
  init {
    holder.addCallback(this)
  }

  override fun surfaceCreated(holder: SurfaceHolder) = Unit

  override fun surfaceChanged(holder: SurfaceHolder, format: Int, width: Int, height: Int) =
      setSurface(holder.surface)

  override fun surfaceDestroyed(holder: SurfaceHolder) = setSurface(null)

  companion object {
    /** Returns only when the thread that draws has let the old surface go. */
    @JvmStatic private external fun setSurface(surface: Surface?)
  }
}

class SceneViewManager : SimpleViewManager<SceneSurface>() {
  override fun getName() = NAME

  override fun createViewInstance(context: ThemedReactContext) = SceneSurface(context)

  companion object {
    const val NAME = "VoidRollSceneView"
  }
}
