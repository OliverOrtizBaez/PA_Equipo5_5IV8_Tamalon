package com.tamalon.app.ui;

import android.content.Intent;
import android.os.Bundle;
import android.view.View;
import android.widget.Button;
import android.widget.ImageView;
import android.widget.TextView;
import android.widget.Toast;
import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatActivity;
import com.tamalon.app.R;
import com.tamalon.app.model.Usuario;
import com.tamalon.app.network.ApiClient;
import com.tamalon.app.network.ApiErrorHelper;
import com.tamalon.app.network.ChatConversacionRequest;
import com.tamalon.app.network.ChatConversacionIniciadaResponse;
import com.tamalon.app.network.EventoRequest;
import com.tamalon.app.network.FavoritosConteoResponse;
import com.tamalon.app.network.VendedorListaDto;
import com.tamalon.app.network.VendedoresListaResponse;
import com.tamalon.app.repository.UsuarioRepository;
import com.tamalon.app.service.AutenticacionService;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import retrofit2.Call;
import retrofit2.Callback;
import retrofit2.Response;
import retrofit2.Response;

/** El Cliente ve el perfil del Vendedor y puede reportarlo (RF23.2). */
public class VendedorDetailActivity extends AppCompatActivity {
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private int vendedorId;
    private int clienteId;
    private String planCliente = "gratuito";
    private AutenticacionService authService;
    @Override protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState); setContentView(R.layout.activity_vendor_detail);
        authService = new AutenticacionService(this);
        vendedorId = getIntent().getIntExtra("vendedor_id", -1);
        if (vendedorId > 0) {
            ApiClient.getApiService(this).registrarEvento(new EventoRequest("perfil", vendedorId)).enqueue(new Callback<Void>() {
                @Override public void onResponse(@NonNull Call<Void> call, @NonNull Response<Void> response) {}
                @Override public void onFailure(@NonNull Call<Void> call, @NonNull Throwable t) {}
            });
        }
        planCliente = getIntent().getStringExtra("plan_cliente") == null ? "gratuito" : getIntent().getStringExtra("plan_cliente");
        String nombreExtra = getIntent().getStringExtra("vendedor_nombre");
        String fotoExtra = getIntent().getStringExtra("vendedor_foto");
        ImageView avatarView = findViewById(R.id.vendor_avatar);
        if (nombreExtra != null && !nombreExtra.trim().isEmpty()) {
            ((TextView) findViewById(R.id.vendor_name)).setText(nombreExtra);
        }
        if (avatarView != null) {
            ImagenPerfil.mostrar(avatarView, fotoExtra, this);
        }
        Button catalog = findViewById(R.id.vendor_btn_catalog), chatBtn = findViewById(R.id.vendor_btn_chat), report = findViewById(R.id.vendor_btn_report), back = findViewById(R.id.vendor_btn_back);
        catalog.setOnClickListener(v -> {
            Intent i = new Intent(this, CatalogoPublicoActivity.class);
            i.putExtra("vendedor_id", vendedorId);
            i.putExtra("plan_cliente", planCliente);
            i.putExtra("vendedor_nombre", ((TextView) findViewById(R.id.vendor_name)).getText().toString());
            startActivity(i);
        });
        if (chatBtn != null) chatBtn.setOnClickListener(v -> iniciarChatConVendedor());
        report.setOnClickListener(v -> { Intent i = new Intent(this, ReporteActivity.class); i.putExtra("reportado_id", vendedorId); i.putExtra("reportado_rol", "vendedor"); startActivity(i); });
        back.setOnClickListener(v -> finish());
        authService.obtenerUsuarioActivo(new AutenticacionService.Callback<Usuario>() {
            @Override public void onExito(Usuario u) { clienteId = u.id; }
            @Override public void onError(String r) {}
        });
        if (vendedorId > 0) executor.execute(() -> {
            Usuario u = new UsuarioRepository(this).obtenerPorId(vendedorId);
            runOnUiThread(() -> {
                if (u != null) {
                    ((TextView)findViewById(R.id.vendor_name)).setText(u.nombreCompleto);
                    ((TextView)findViewById(R.id.vendor_phone)).setText(u.telefono == null || u.telefono.trim().isEmpty() ? "No agregado" : u.telefono);
                    ((TextView)findViewById(R.id.vendor_since)).setText(fecha(u.fechaRegistro));
                    ((TextView)findViewById(R.id.vendor_categories)).setText("Puesto ambulante");
                    View badge = findViewById(R.id.vendor_premium_badge);
                    badge.setVisibility(u.esPremium() ? View.VISIBLE : View.GONE);
                    if (avatarView != null && u.fotoUri != null && !u.fotoUri.trim().isEmpty()) {
                        ImagenPerfil.mostrar(avatarView, u.fotoUri, this);
                    }
                }
                cargarFotoDesdeApi(avatarView);
            });
        });
    }

    @Override protected void onResume() {
        super.onResume();
        cargarConteoFavoritos();
    }

    /** Cuántos clientes tienen a este vendedor como favorito (se refresca al volver a la pantalla). */
    private void cargarConteoFavoritos() {
        if (vendedorId <= 0) return;
        ApiClient.getApiService(this).obtenerConteoFavoritos(vendedorId).enqueue(new Callback<FavoritosConteoResponse>() {
            @Override
            public void onResponse(@NonNull Call<FavoritosConteoResponse> call, @NonNull Response<FavoritosConteoResponse> response) {
                if (isFinishing() || isDestroyed()) return;
                if (response.isSuccessful() && response.body() != null) {
                    int n = response.body().totalFavoritos;
                    mostrarConteoFavoritos(getResources().getQuantityString(R.plurals.vendor_favorites_count, n, n));
                } else {
                    mostrarConteoFavoritos(getString(R.string.vendor_favorites_unavailable));
                }
            }
            @Override
            public void onFailure(@NonNull Call<FavoritosConteoResponse> call, @NonNull Throwable t) {
                if (isFinishing() || isDestroyed()) return;
                mostrarConteoFavoritos(getString(R.string.vendor_favorites_unavailable));
            }
        });
    }

    private void mostrarConteoFavoritos(String texto) {
        TextView tv = findViewById(R.id.vendor_favorites_count);
        if (tv != null) tv.setText(texto);
    }

    private void cargarFotoDesdeApi(ImageView avatarView) {
        ApiClient.getApiService(this).obtenerVendedores(null, null, 1, 50).enqueue(new Callback<VendedoresListaResponse>() {
            @Override
            public void onResponse(Call<VendedoresListaResponse> call, Response<VendedoresListaResponse> response) {
                if (response.isSuccessful() && response.body() != null && response.body().vendedores != null) {
                    for (VendedorListaDto v : response.body().vendedores) {
                        if (v.idUsuario == vendedorId) {
                            if (v.nombreCompleto != null) {
                                ((TextView) findViewById(R.id.vendor_name)).setText(v.nombreCompleto);
                            }
                            if (avatarView != null && v.fotoPerfil != null && !v.fotoPerfil.trim().isEmpty()) {
                                ImagenPerfil.mostrar(avatarView, v.fotoPerfil, VendedorDetailActivity.this);
                            }
                            View badge = findViewById(R.id.vendor_premium_badge);
                            if (badge != null) {
                                badge.setVisibility("premium".equalsIgnoreCase(v.plan) ? View.VISIBLE : View.GONE);
                            }
                            break;
                        }
                    }
                }
            }
            @Override public void onFailure(Call<VendedoresListaResponse> call, Throwable t) { }
        });
    }

    private void iniciarChatConVendedor() {
        if (vendedorId < 1) {
            Toast.makeText(this, "ID de vendedor inválido", Toast.LENGTH_SHORT).show();
            return;
        }
        ApiClient.getApiService(this).iniciarConversacion(new ChatConversacionRequest(vendedorId)).enqueue(new Callback<ChatConversacionIniciadaResponse>() {
            @Override
            public void onResponse(@NonNull Call<ChatConversacionIniciadaResponse> call, @NonNull Response<ChatConversacionIniciadaResponse> response) {
                if (response.isSuccessful() && response.body() != null) {
                    int idConv = response.body().idConversacion;
                    Intent i = new Intent(VendedorDetailActivity.this, ChatActivity.class);
                    i.putExtra("id_conversacion", idConv);
                    TextView tvName = findViewById(R.id.vendor_name);
                    i.putExtra("contraparte_nombre", tvName != null ? tvName.getText().toString() : "Vendedor");
                    String fotoExtra = getIntent().getStringExtra("vendedor_foto");
                    i.putExtra("contraparte_foto", fotoExtra != null ? fotoExtra : "");
                    startActivity(i);
                } else {
                    String err = ApiErrorHelper.parseError(VendedorDetailActivity.this, null, response);
                    Toast.makeText(VendedorDetailActivity.this, err, Toast.LENGTH_LONG).show();
                }
            }

            @Override
            public void onFailure(@NonNull Call<ChatConversacionIniciadaResponse> call, @NonNull Throwable t) {
                String err = ApiErrorHelper.parseError(VendedorDetailActivity.this, t, null);
                Toast.makeText(VendedorDetailActivity.this, err, Toast.LENGTH_LONG).show();
            }
        });
    }
    private String fecha(long millis) { return millis <= 0 ? "—" : new SimpleDateFormat("dd/MM/yyyy", new Locale("es", "MX")).format(new Date(millis)); }
    @Override protected void onDestroy() { super.onDestroy(); executor.shutdown(); }
}
