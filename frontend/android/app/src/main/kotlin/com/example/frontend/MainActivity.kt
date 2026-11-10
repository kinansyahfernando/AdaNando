package com.example.frontend

import android.view.WindowManager
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

class MainActivity : FlutterActivity() {
    // Saluran untuk menyalakan/mematikan FLAG_SECURE.
    // Saat menyala: screenshot & rekam layar diblokir, dan tampilan di
    // daftar aplikasi terakhir (recent apps) menjadi hitam.
    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)

        MethodChannel(flutterEngine.dartExecutor.binaryMessenger, "adanando/secure")
            .setMethodCallHandler { call, result ->
                when (call.method) {
                    "enable" -> {
                        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
                        result.success(null)
                    }
                    "disable" -> {
                        window.clearFlags(WindowManager.LayoutParams.FLAG_SECURE)
                        result.success(null)
                    }
                    // Kunci aplikasi (screen pinning): Home / Recent tidak bisa dipakai keluar
                    "pin" -> {
                        try { startLockTask() } catch (e: Exception) { /* tidak didukung: abaikan */ }
                        result.success(null)
                    }
                    "unpin" -> {
                        try { stopLockTask() } catch (e: Exception) { /* sedang tidak terkunci: abaikan */ }
                        result.success(null)
                    }
                    else -> result.notImplemented()
                }
            }
    }
}
