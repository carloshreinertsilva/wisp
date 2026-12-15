package br.dev.chstech.wisp;

import android.content.pm.ActivityInfo;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Prende a tela no modo do jogo, mesmo com a rotação do celular travada. Deitado vale para os dois lados. */
@CapacitorPlugin(name = "Tela")
public class TelaPlugin extends Plugin {

    @PluginMethod
    public void girar(PluginCall call) {
        boolean emPe = Boolean.TRUE.equals(call.getBoolean("emPe", false));
        getActivity().runOnUiThread(() -> {
            getActivity().setRequestedOrientation(
                emPe ? ActivityInfo.SCREEN_ORIENTATION_PORTRAIT : ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE
            );
            call.resolve();
        });
    }
}
