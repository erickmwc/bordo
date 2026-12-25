package app.bordo.travel;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(BookPrinterPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
