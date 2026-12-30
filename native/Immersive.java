package org.jmclean.backup;

import android.app.*;
import android.os.*;
import android.view.*;
import java.util.*;

final class Immersive {
    private static volatile boolean immersive = false;
    private static Activity current;
    private static final Handler main = new Handler(Looper.getMainLooper());
    private static final WeakHashMap<View, Boolean> attached = new WeakHashMap<>();
    private static final Runnable rehide = new Runnable() {
        @Override public void run() {
            if (immersive) apply(current);
        }
    };

    // 只在阅读窗口请求同分辨率的 120 Hz。系统保留最终选择权，不改全局刷新率。
    private static final WeakHashMap<Window, Integer> readerModes = new WeakHashMap<>();

    private static void readerRefresh(Activity a, Window w, View decor) {
        if (Build.VERSION.SDK_INT < 23) return;
        WindowManager.LayoutParams lp = w.getAttributes();
        Integer requested = readerModes.get(w);
        PowerManager power = (PowerManager) a.getSystemService(Activity.POWER_SERVICE);
        boolean enabled = immersive && (power == null || !power.isPowerSaveMode());
        if (requested != null) {
            if (!enabled) {
                readerModes.remove(w);
                if (lp.preferredDisplayModeId == requested && lp.preferredRefreshRate == 120f) {
                    lp.preferredDisplayModeId = 0;
                    lp.preferredRefreshRate = 0;
                    w.setAttributes(lp);
                }
            }
            return;
        }
        // 已有窗口偏好或用户限制上限时，沿用原值。
        if (!enabled || lp.preferredDisplayModeId != 0 || lp.preferredRefreshRate != 0) return;
        Display display = decor.getDisplay();
        if (display == null || display.getDisplayId() != Display.DEFAULT_DISPLAY) return;
        float peak;
        try {
            peak = android.provider.Settings.System.getFloat(a.getContentResolver(), "peak_refresh_rate", 0);
        } catch (SecurityException ignored) {
            return;
        }
        if (peak > 0 && peak < 119f) return;
        Display.Mode active = display.getMode();
        if (active.getRefreshRate() > 121f) return;
        for (Display.Mode m : display.getSupportedModes()) {
            if (m.getPhysicalWidth() != active.getPhysicalWidth() || m.getPhysicalHeight() != active.getPhysicalHeight()
                    || Math.abs(m.getRefreshRate() - 120f) >= 1f) continue;
            lp.preferredDisplayModeId = m.getModeId();
            lp.preferredRefreshRate = 120f;
            w.setAttributes(lp);
            readerModes.put(w, m.getModeId());
            return;
        }
    }


    static void configureWindow(Activity a) {
        if (a == null || a.isFinishing() || a.isDestroyed()) return;
        Window w = a.getWindow();
        if (w == null) return;
        if (Build.VERSION.SDK_INT >= 18) {
            WindowManager.LayoutParams lp = w.getAttributes();
            if (lp.rotationAnimation != WindowManager.LayoutParams.ROTATION_ANIMATION_CROSSFADE) {
                lp.rotationAnimation = WindowManager.LayoutParams.ROTATION_ANIMATION_CROSSFADE;
                w.setAttributes(lp);
            }
        }
        final View decor = w.getDecorView();
        if (decor == null || attached.containsKey(decor)) return;
        attached.put(decor, Boolean.TRUE);
        decor.getViewTreeObserver().addOnWindowFocusChangeListener(new ViewTreeObserver.OnWindowFocusChangeListener() {
            @Override public void onWindowFocusChanged(boolean hasFocus) {
                if (hasFocus && immersive) {
                    apply(a);
                    main.removeCallbacks(rehide);
                    main.postDelayed(rehide, 200);
                }
            }
        });
        // Android 11 在旧版 RN 重排后会丢失滑动唤出行为，下一次轻触被系统导航栏截走。
        if (Build.VERSION.SDK_INT < 31) {
            decor.setOnSystemUiVisibilityChangeListener(new View.OnSystemUiVisibilityChangeListener() {
                @Override public void onSystemUiVisibilityChange(int visibility) {
                    if (immersive && (visibility & View.SYSTEM_UI_FLAG_FULLSCREEN) == 0) {
                        main.removeCallbacks(rehide);
                        main.postDelayed(rehide, 1800);
                    }
                }
            });
        }
    }

    static void set(final Activity a, final boolean on) {
        immersive = on;
        if (a != null) current = a;
        main.post(new Runnable() {
            @Override public void run() {
                Activity target = a != null ? a : current;
                if (target != null) configureWindow(target);
                apply(target);
                if (on && immersive) {
                    main.postDelayed(rehide, 250);
                }
            }
        });
    }

    static void onResume(final Activity a) {
        current = a;
        configureWindow(a);
        if (immersive) {
            apply(a);
            main.removeCallbacks(rehide);
            main.postDelayed(rehide, 120);
        }
    }

    static void onDestroy(Activity a) {
        if (current == a) current = null;
    }

    @SuppressWarnings("deprecation")
    private static void apply(Activity a) {
        if (a == null || a.isFinishing() || a.isDestroyed()) return;
        main.removeCallbacks(rehide);
        Window w = a.getWindow();
        if (w == null) return;
        View d = w.getDecorView();
        if (d == null) return;
        readerRefresh(a, w, d);
        if (immersive) {
            if (Build.VERSION.SDK_INT >= 28) {
                WindowManager.LayoutParams lp = w.getAttributes();
                if (lp.layoutInDisplayCutoutMode != WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES) {
                    lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
                    w.setAttributes(lp);
                }
            }
            if (Build.VERSION.SDK_INT >= 31) {
                w.clearFlags(WindowManager.LayoutParams.FLAG_FULLSCREEN);
                WindowInsetsController c = w.getInsetsController();
                if (c != null) {
                    c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                    c.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                }
            } else {
                d.setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                    | View.SYSTEM_UI_FLAG_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                );
            }
        } else {
            if (Build.VERSION.SDK_INT >= 31) {
                WindowInsetsController c = w.getInsetsController();
                if (c != null) {
                    c.show(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                }
            } else {
                d.setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
            }
        }
    }
}
