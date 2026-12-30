package tr.kisisel.turkiyeatlasi;

import android.content.Intent;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Köprü super.onCreate içinde kurulur; sonra kaydedilen eklenti ona girmez.
        registerPlugin(AtlasPrintPlugin.class);
        registerPlugin(AtlasWidgetPlugin.class);
        registerPlugin(AtlasSettingsPlugin.class);
        registerPlugin(AtlasFilePlugin.class);
        // Android uygulamayı yeniden kurarken ve son uygulamalardan açarken ilk niyeti yeniden verir, köprü de onu
        // super.onCreate içinde okur: saatler önceki widget dokunuşu aynı ekranı bir daha açardı.
        Intent intent = getIntent();
        boolean replayed = savedInstanceState != null || (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0;
        if (replayed && WidgetRules.isWidgetAddress(intent.getDataString())) {
            setIntent(new Intent(Intent.ACTION_MAIN));
        }
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
