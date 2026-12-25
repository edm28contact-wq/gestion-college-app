package fr.chambertin.temperatures;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public final class WakeReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context context,Intent intent){
        if("fr.chambertin.temperatures.SCHEDULE_WAKE".equals(intent.getAction()))ScreenPower.wake(context);
        else if("fr.chambertin.temperatures.MAINTENANCE_END".equals(intent.getAction()))MainActivity.finishRemoteMaintenance(context);
    }
}
