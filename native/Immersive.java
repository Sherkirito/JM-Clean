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
