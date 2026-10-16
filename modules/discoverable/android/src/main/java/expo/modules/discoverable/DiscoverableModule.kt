package expo.modules.discoverable

import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothManager
import android.content.Context
import android.provider.Settings
import expo.modules.kotlin.activityresult.AppContextActivityResultLauncher
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class DiscoverableModule : Module() {
  companion object {
    private const val DEFAULT_SECONDS = 120
    private const val MAX_SECONDS = 300
    private const val PLACEHOLDER_ADDRESS = "02:00:00:00:00:00"
  }

  private lateinit var launcher: AppContextActivityResultLauncher<DiscoverableInput, Int>

  override fun definition() = ModuleDefinition {
    Name("Discoverable")

    RegisterActivityContracts {
      launcher = registerForActivityResult(DiscoverableContract())
    }

    // Resuelve con la duración concedida en segundos (0 si el usuario rechazó).
    AsyncFunction("requestDiscoverable") Coroutine { seconds: Int ->
      val duration = if (seconds in 1..MAX_SECONDS) seconds else DEFAULT_SECONDS
      launcher.launch(DiscoverableInput(duration))
    }

    // Nombre y dirección MAC del adaptador Bluetooth local. El nombre requiere
    // BLUETOOTH_CONNECT en Android 12+. La MAC puede no estar disponible para
    // apps normales, en cuyo caso se devuelve lo que el sistema permita.
    AsyncFunction("getAdapterInfo") {
      val context: Context = appContext.reactContext
        ?: appContext.currentActivity?.applicationContext
        ?: throw IllegalStateException("Contexto de Android no disponible")
      val adapter = (context.getSystemService(Context.BLUETOOTH_SERVICE) as? BluetoothManager)?.adapter
      mapOf(
        "name" to resolverNombre(adapter),
        "address" to resolverAddress(context, adapter),
      )
    }
  }

  private fun resolverNombre(adapter: BluetoothAdapter?): String = try {
    adapter?.name?.trim().orEmpty()
  } catch (e: SecurityException) {
    ""
  }

  private fun resolverAddress(context: Context, adapter: BluetoothAdapter?): String {
    // En la mayoría de los equipos la MAC real sólo se obtiene de Settings.Secure;
    // `adapter.address` devuelve 02:00:00:00:00:00 desde Android 6.
    val deSettings = try {
      Settings.Secure.getString(context.contentResolver, "bluetooth_address")
    } catch (e: Exception) {
      null
    }
    if (!deSettings.isNullOrBlank() && deSettings != PLACEHOLDER_ADDRESS) {
      return deSettings
    }
    val delAdapter = try {
      adapter?.address
    } catch (e: SecurityException) {
      null
    }
    return if (!delAdapter.isNullOrBlank()) delAdapter else ""
  }
}
