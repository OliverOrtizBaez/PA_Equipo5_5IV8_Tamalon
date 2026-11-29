package com.tamalon.app.ui;

import android.content.Intent;
import android.os.Bundle;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatActivity;

import com.tamalon.app.R;
import com.tamalon.app.network.ApiClient;
import com.tamalon.app.network.ApiErrorHelper;
import com.tamalon.app.network.ApiService;
import com.tamalon.app.network.EstadisticasResponse;
import com.tamalon.app.service.AutenticacionService;

import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Locale;

import retrofit2.Call;
import retrofit2.Callback;
import retrofit2.Response;

/**
 * Pantalla de Estadísticas del Vendedor (Tamalon v2).
 * Requiere cuenta Premium y permite consultar estadísticas en rangos de 7, 30 o 90 días.
 */
public class EstadisticasActivity extends AppCompatActivity {

    private String plan = "gratuito";
    private int usuarioId = -1;
    private View lockedView, contentLayout;
    private ProgressBar progressBar;
    private TextView tvError, tvHoras, tvKm, tvVisitas, tvFavoritosNuevos, tvTopProductos, tvSinVistas, tvDetalleRecorrido;
    private Button btn7, btn30, btn90, btnUpgrade, btnBack;
    private ApiService apiService;
    private AutenticacionService authService;
    private int selectedDays = 30;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_estadisticas);

        if (getIntent().getStringExtra("plan") != null) {
            plan = getIntent().getStringExtra("plan");
        }
        usuarioId = getIntent().getIntExtra("usuario_id", -1);

        apiService = ApiClient.getApiService(this);
        authService = new AutenticacionService(this);

        lockedView = findViewById(R.id.estadisticas_locked_view);
        contentLayout = findViewById(R.id.estadisticas_content_layout);
        progressBar = findViewById(R.id.estadisticas_progress);
        tvError = findViewById(R.id.estadisticas_error_text);
        tvHoras = findViewById(R.id.tv_horas);
        tvKm = findViewById(R.id.tv_km);
        tvVisitas = findViewById(R.id.tv_visitas);
        tvFavoritosNuevos = findViewById(R.id.tv_favoritos_nuevos);
        tvTopProductos = findViewById(R.id.tv_top_productos);
        tvSinVistas = findViewById(R.id.tv_sin_vistas);
        tvDetalleRecorrido = findViewById(R.id.tv_detalle_recorrido);

        btn7 = findViewById(R.id.btn_range_7);
        btn30 = findViewById(R.id.btn_range_30);
        btn90 = findViewById(R.id.btn_range_90);
        btnUpgrade = findViewById(R.id.btn_upgrade_premium);
        btnBack = findViewById(R.id.estadisticas_btn_back);

        if (btnBack != null) btnBack.setOnClickListener(v -> finish());
        if (btnUpgrade != null) btnUpgrade.setOnClickListener(v -> {
            Intent i = new Intent(this, PagoActivity.class);
            i.putExtra("usuario_id", usuarioId);
            startActivity(i);
        });

        btn7.setOnClickListener(v -> cambiarRango(7));
        btn30.setOnClickListener(v -> cambiarRango(30));
        btn90.setOnClickListener(v -> cambiarRango(90));

        actualizarSeleccionRangoButton();

        if (!"premium".equalsIgnoreCase(plan)) {
            mostrarPantallaBloqueada("Las estadísticas son una función exclusiva de cuentas Premium.");
        } else {
            cargarEstadisticas();
        }
    }

    private void cambiarRango(int dias) {
        selectedDays = dias;
        actualizarSeleccionRangoButton();
        cargarEstadisticas();
    }

    private void actualizarSeleccionRangoButton() {
        btn7.setAlpha(selectedDays == 7 ? 1.0f : 0.6f);
        btn30.setAlpha(selectedDays == 30 ? 1.0f : 0.6f);
        btn90.setAlpha(selectedDays == 90 ? 1.0f : 0.6f);
    }

    private void mostrarPantallaBloqueada(String mensaje) {
        if (contentLayout != null) contentLayout.setVisibility(View.GONE);
        if (lockedView != null) lockedView.setVisibility(View.VISIBLE);
        if (tvError != null) {
            tvError.setText(mensaje);
            tvError.setVisibility(View.VISIBLE);
        }
    }

    private void cargarEstadisticas() {
        if (progressBar != null) progressBar.setVisibility(View.VISIBLE);
        if (tvError != null) tvError.setVisibility(View.GONE);

        SimpleDateFormat sdf = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        Calendar cal = Calendar.getInstance();
        String hasta = sdf.format(cal.getTime());
        cal.add(Calendar.DAY_OF_YEAR, -selectedDays);
        String desde = sdf.format(cal.getTime());

        apiService.obtenerEstadisticasVendedor(desde, hasta).enqueue(new Callback<EstadisticasResponse>() {
            @Override
            public void onResponse(@NonNull Call<EstadisticasResponse> call, @NonNull Response<EstadisticasResponse> response) {
                if (isFinishing() || isDestroyed()) return;
                if (progressBar != null) progressBar.setVisibility(View.GONE);

                if (response.isSuccessful() && response.body() != null) {
                    if (contentLayout != null) contentLayout.setVisibility(View.VISIBLE);
                    if (lockedView != null) lockedView.setVisibility(View.GONE);
                    renderizarEstadisticas(response.body());
                } else if (response.code() == 403) {
                    plan = "gratuito";
                    mostrarPantallaBloqueada("Tu cuenta no es Premium o se requiere suscripción para ver estadísticas (Código: PREMIUM_REQUERIDO).");
                } else if (response.code() == 401) {
                    Toast.makeText(EstadisticasActivity.this, "Sesión vencida", Toast.LENGTH_SHORT).show();
                    authService.cerrarSesion();
                    Intent i = new Intent(EstadisticasActivity.this, LoginActivity.class);
                    i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
                    startActivity(i);
                    finish();
                } else {
                    String err = ApiErrorHelper.parseError(EstadisticasActivity.this, null, response);
                    if (tvError != null) {
                        tvError.setText(err);
                        tvError.setVisibility(View.VISIBLE);
                    }
                }
            }

            @Override
            public void onFailure(@NonNull Call<EstadisticasResponse> call, @NonNull Throwable t) {
                if (isFinishing() || isDestroyed()) return;
                if (progressBar != null) progressBar.setVisibility(View.GONE);
                String err = ApiErrorHelper.parseError(EstadisticasActivity.this, t, null);
                if (tvError != null) {
                    tvError.setText(err);
                    tvError.setVisibility(View.VISIBLE);
                }
            }
        });
    }

    private void renderizarEstadisticas(EstadisticasResponse data) {
        if (data.recorrido != null) {
            if (tvHoras != null) tvHoras.setText(String.format(Locale.US, "%.1fh", data.recorrido.horas));
            if (tvKm != null) tvKm.setText(String.format(Locale.US, "%.1f km", data.recorrido.km));
        }

        if (data.visitas != null) {
            if (tvVisitas != null) tvVisitas.setText(String.valueOf(data.visitas.total));
        }

        if (data.favoritos != null) {
            if (tvFavoritosNuevos != null) tvFavoritosNuevos.setText(String.valueOf(data.favoritos.nuevos));
        }

        if (tvTopProductos != null) {
            if (data.topProductos != null && !data.topProductos.isEmpty()) {
                StringBuilder sb = new StringBuilder();
                for (EstadisticasResponse.TopProducto tp : data.topProductos) {
                    sb.append("• ").append(tp.nombre).append(" (").append(tp.vistas).append(" vistas)\n");
                }
                tvTopProductos.setText(sb.toString().trim());
            } else {
                tvTopProductos.setText("Sin productos destacados en este periodo.");
            }
        }

        if (tvSinVistas != null) {
            if (data.sinVistas != null && !data.sinVistas.isEmpty()) {
                StringBuilder sb = new StringBuilder();
                for (EstadisticasResponse.SinVista sv : data.sinVistas) {
                    sb.append("• ").append(sv.nombre).append("\n");
                }
                tvSinVistas.setText(sb.toString().trim());
            } else {
                tvSinVistas.setText("¡Excelente! Todos tus productos tienen vistas.");
            }
        }

        if (tvDetalleRecorrido != null) {
            StringBuilder sb = new StringBuilder();
            if (data.recorrido != null && data.recorrido.porDia != null) {
                sb.append("Días con recorrido registrado: ").append(data.recorrido.porDia.size()).append("\n");
                for (EstadisticasResponse.RecorridoDia rd : data.recorrido.porDia) {
                    sb.append("• ").append(rd.fecha).append(": ").append(String.format(Locale.US, "%.1fh", rd.horas)).append(", ").append(String.format(Locale.US, "%.1fkm", rd.km)).append("\n");
                }
            } else {
                sb.append("Sin registros diarios de recorrido en este periodo.");
            }
            tvDetalleRecorrido.setText(sb.toString().trim());
        }
    }
}
