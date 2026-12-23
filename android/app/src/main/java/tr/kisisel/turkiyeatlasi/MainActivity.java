package tr.kisisel.turkiyeatlasi;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Köprü super.onCreate içinde kurulur; sonra kaydedilen eklenti ona girmez.
        registerPlugin(AtlasPrintPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
