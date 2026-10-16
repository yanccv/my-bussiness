package expo.modules.discoverable

import android.app.Activity
import android.bluetooth.BluetoothAdapter
import android.content.Context
import android.content.Intent
import expo.modules.kotlin.activityresult.AppContextActivityResultContract
import java.io.Serializable

/**
 * Entrada del contrato: cuántos segundos se pedirá que el equipo sea visible.
 */
internal data class DiscoverableInput(val seconds: Int) : Serializable

/**
 * Dispara el diálogo del sistema [BluetoothAdapter.ACTION_REQUEST_DISCOVERABLE],
 * que es la única forma de que Android vuelva descubrible el equipo. La librería
 * `react-native-bluetooth-classic` no expone una API para esto.
 *
 * El `resultCode` que devuelve Android en este intent es la duración concedida
 * en segundos, o [Activity.RESULT_CANCELED] (0) si el usuario rechazó.
 */
internal class DiscoverableContract : AppContextActivityResultContract<DiscoverableInput, Int> {
  override fun createIntent(context: Context, input: DiscoverableInput): Intent =
    Intent(BluetoothAdapter.ACTION_REQUEST_DISCOVERABLE).apply {
      putExtra(BluetoothAdapter.EXTRA_DISCOVERABLE_DURATION, input.seconds)
    }

  override fun parseResult(input: DiscoverableInput, resultCode: Int, intent: Intent?): Int =
    if (resultCode == Activity.RESULT_CANCELED) 0 else resultCode
}
