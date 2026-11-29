package com.tamalon.app.ui;

import android.Manifest;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.tamalon.app.config.AppConfig;
import java.util.Collections;
import android.content.res.ColorStateList;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.RippleDrawable;
import android.os.Bundle;
import android.text.Editable;
import android.text.TextWatcher;
import android.util.Log;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.EditText;
import android.widget.ImageButton;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatActivity;

import com.tamalon.app.BuildConfig;
import com.tamalon.app.R;
import com.tamalon.app.data.local.AppDatabase;
import com.tamalon.app.model.Favorito;
import com.tamalon.app.model.Producto;
import com.tamalon.app.model.Usuario;
import com.tamalon.app.network.*;
import com.tamalon.app.service.AutenticacionService;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import retrofit2.Call;
import retrofit2.Callback;
import retrofit2.Response;

/**
 * Pantalla de búsqueda de vendedores de la zona conectada a la API.
 * Soporta modo oscuro, filtros dinámicos por tipo de vendedor y toggle de favoritos.
 */
public class ListaVendedoresActivity extends AppCompatActivity {

    private static final String TAG = "ListaVendedoresActivity";
    private static boolean loggedVendedores = false;

    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private AppDatabase db;
    private ApiService apiService;
    private int usuarioId = -1;
    private String rol = "cliente";
    private String plan = "gratuito";
    private String filtroTexto = "";

    private final List<TipoVendedorDto> listaTipos = new ArrayList<>();
    private Integer idTipoVendedorSeleccionado = null;

    private ScrollView scrollView;
    private LinearLayout resultsContainer;
    private View emptyState;
    private TextView tvCountBadge;
    private LinearLayout categoryFiltersContainer;

    private LinearLayout selectedCard;
    private ImageView ivSelectedAvatar;
    private TextView tvSelectedName;
    private TextView tvSelectedStatus;
    private TextView tvSelectedDesc;
    private Button btnSelectedCatalog;
    private Button btnSelectedFavorite;
    private ImageButton btnSelectedClose;
    private VendedorListaDto vendedorSeleccionadoActual;

    private final List<VendedorListaDto> listaVendedores = new ArrayList<>();
    private final Set<Integer> favoritosIds = new HashSet<>();
    private final Map<Integer, String> categoriasPorVendedor = new HashMap<>();
    private final Map<Integer, String> productosTextoPorVendedor = new HashMap<>();
    private final Set<Integer> productosCargadosVendedor = new HashSet<>();

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        setContentView(R.layout.activity_list);

        usuarioId = getIntent().getIntExtra("usuario_id", -1);
        if (getIntent().getStringExtra("rol") != null) rol = getIntent().getStringExtra("rol");
        if (getIntent().getStringExtra("plan") != null) plan = getIntent().getStringExtra("plan");

        db = AppDatabase.getInstance(this);
        apiService = ApiClient.getApiService(this);

        scrollView = findViewById(R.id.list_scroll_view);
        resultsContainer = findViewById(R.id.list_results);
        emptyState = findViewById(R.id.list_empty_state);
        tvCountBadge = findViewById(R.id.list_count_badge);
        categoryFiltersContainer = findViewById(R.id.list_category_filters);

        View btnNotificaciones = findViewById(R.id.list_btn_notifications);
        if (btnNotificaciones != null) {
            btnNotificaciones.setOnClickListener(v ->
                    Toast.makeText(this, "Aún no tienes notificaciones. Activa los avisos de tus favoritos en Perfil > Configuración.", Toast.LENGTH_LONG).show());
        }

        selectedCard = findViewById(R.id.list_selected_card);
        ivSelectedAvatar = findViewById(R.id.list_selected_avatar);
        tvSelectedName = findViewById(R.id.list_selected_name);
        tvSelectedStatus = findViewById(R.id.list_selected_status);
        tvSelectedDesc = findViewById(R.id.list_selected_description);
        btnSelectedCatalog = findViewById(R.id.list_selected_btn_catalog);
        btnSelectedFavorite = findViewById(R.id.list_selected_btn_favorite);
        btnSelectedClose = findViewById(R.id.list_selected_btn_close);

        if (btnSelectedCatalog != null) {
            btnSelectedCatalog.setBackgroundTintList(null);
        }
        if (btnSelectedFavorite != null) {
            btnSelectedFavorite.setBackgroundTintList(null);
        }

        if (btnSelectedClose != null) {
            btnSelectedClose.setOnClickListener(v -> {
                if (selectedCard != null) selectedCard.setVisibility(View.GONE);
                vendedorSeleccionadoActual = null;
            });
        }

        if (btnSelectedCatalog != null) {
            btnSelectedCatalog.setOnClickListener(v -> {
                if (vendedorSeleccionadoActual != null) {
                    Intent i = new Intent(this, CatalogoPublicoActivity.class);
                    i.putExtra("vendedor_id", vendedorSeleccionadoActual.idUsuario);
                    i.putExtra("plan_cliente", plan);
                    i.putExtra("vendedor_nombre", vendedorSeleccionadoActual.nombreCompleto);
                    startActivity(i);
                }
            });
        }

        if (btnSelectedFavorite != null) {
            btnSelectedFavorite.setOnClickListener(v -> {
                if (vendedorSeleccionadoActual != null) {
                    toggleFavorito(vendedorSeleccionadoActual);
                }
            });
        }

        BottomNavigation.configurar(this, findViewById(android.R.id.content), usuarioId, rol, plan);

        EditText search = findViewById(R.id.list_search);
        search.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int start, int count, int after) {}
            @Override public void onTextChanged(CharSequence s, int start, int before, int count) {
                filtroTexto = s.toString().trim().toLowerCase(Locale.ROOT);
                cargarVendedoresDeApi();
            }
            @Override public void afterTextChanged(Editable e) {}
        });

        cargarTiposVendedor();
        sincronizarUsuarioYCargar();
    }

    @Override
    protected void onResume() {
        super.onResume();
        cargarTiposVendedor();
        cargarFavoritos();
        if (ubicacionCliente != null && usuarioId > 0) cargarVendedoresDeApi();
        render();
    }

    @Override
    protected void onPause() {
        super.onPause();
        detenerBusquedaUbicacion();
    }

    private void sincronizarUsuarioYCargar() {
        new AutenticacionService(this).obtenerUsuarioActivo(new AutenticacionService.Callback<Usuario>() {
            @Override
            public void onExito(Usuario u) {
                runOnUiThread(() -> {
                    usuarioId = u.id;
                    if (u.rol != null) rol = u.rol;
                    if (u.plan != null) plan = u.plan;
                    View campanita = findViewById(R.id.list_btn_notifications);
                    if (campanita != null) campanita.setVisibility(u.esCliente() ? View.VISIBLE : View.GONE);
                    BottomNavigation.configurar(ListaVendedoresActivity.this, findViewById(android.R.id.content), usuarioId, rol, plan);
                    cargarTiposVendedor();
                    cargarFavoritos();
                    cargarVendedoresDeApi();
                });
            }

            @Override
            public void onError(String m) {
                runOnUiThread(() -> {
                    cargarTiposVendedor();
                    cargarFavoritos();
                    cargarVendedoresDeApi();
                });
            }
        });
    }

    private void cargarTiposVendedor() {
        apiService.obtenerTiposVendedor().enqueue(new Callback<List<TipoVendedorDto>>() {
            @Override
            public void onResponse(@NonNull Call<List<TipoVendedorDto>> call, @NonNull Response<List<TipoVendedorDto>> response) {
                listaTipos.clear();
                if (response.isSuccessful() && response.body() != null) {
                    listaTipos.addAll(response.body());
                }
                construirChipsTipos();
            }

            @Override
            public void onFailure(@NonNull Call<List<TipoVendedorDto>> call, @NonNull Throwable t) {
                construirChipsTipos();
            }
        });
    }

    private void cargarFavoritos() {
        if (usuarioId > 0) {
            executor.execute(() -> {
                List<Favorito> locales = db.favoritoDao().obtenerListaPorCliente(usuarioId);
                runOnUiThread(() -> {
                    for (Favorito f : locales) {
                        favoritosIds.add(f.vendedorId);
                    }
                    if (vendedorSeleccionadoActual != null) {
                        actualizarBotonFavorito(vendedorSeleccionadoActual);
                    }
                    render();
                });
            });
        }

        apiService.obtenerFavoritos().enqueue(new Callback<FavoritosResponse>() {
            @Override
            public void onResponse(@NonNull Call<FavoritosResponse> call, @NonNull Response<FavoritosResponse> response) {
                if (response.isSuccessful() && response.body() != null) {
                    Set<Integer> apiIds = new HashSet<>();
                    List<FavoritoDto> lista = response.body().favoritos;
                    if (lista != null) {
                        SharedPreferences cache = usuarioId > 0
                                ? getSharedPreferences("tamalon_fav_cache_" + usuarioId, MODE_PRIVATE)
                                : null;
                        SharedPreferences.Editor ed = cache != null ? cache.edit() : null;
                        for (FavoritoDto f : lista) {
                            int idVend = f.idVendedor > 0 ? f.idVendedor : (f.vendedor != null ? f.vendedor.idUsuario : 0);
                            if (idVend > 0) {
                                apiIds.add(idVend);
                                String nombre = f.nombreVendedor != null ? f.nombreVendedor
                                        : (f.vendedor != null && f.vendedor.nombreCompleto != null ? f.vendedor.nombreCompleto : "Puesto de Vendedor");
                                String foto = f.fotoPerfil != null ? f.fotoPerfil
                                        : (f.vendedor != null ? f.vendedor.fotoPerfil : null);
                                if (ed != null) {
                                    ed.putString("vendor_" + idVend, nombre);
                                    if (foto != null && !foto.trim().isEmpty()) {
                                        ed.putString("foto_" + idVend, foto.trim());
                                    }
                                }
                            }
                        }
                        if (ed != null) ed.apply();
                    }
                    if (usuarioId > 0) {
                        executor.execute(() -> {
                            for (Integer idVend : apiIds) {
                                db.favoritoDao().insertar(new Favorito(usuarioId, idVend));
                            }
                        });
                    }
                    favoritosIds.addAll(apiIds);
                    if (vendedorSeleccionadoActual != null) {
                        actualizarBotonFavorito(vendedorSeleccionadoActual);
                    }
                    render();
                }
            }

            @Override
            public void onFailure(@NonNull Call<FavoritosResponse> call, @NonNull Throwable t) {
                // Conserva caché local
            }
        });
    }

    /**
     * Carga los vendedores EN RUTA cercanos a la ubicación real del cliente (radio de AppConfig.RADIO_KM).
     * Nunca se usan coordenadas inventadas: si no hay ubicación se muestra un mensaje.
     */
    private void cargarVendedoresDeApi() {
        if (ubicacionCliente != null && edadMs(ubicacionCliente) <= 5 * 60_000L) {
            cargarCercanos(ubicacionCliente);
        } else {
            ubicacionCliente = null;
            obtenerUbicacionYCargar();
        }
    }

    private void cargarCategoriasDeVendedores() {
        for (VendedorListaDto v : listaVendedores) {
            if (v.categorias != null && !v.categorias.trim().isEmpty()) {
                categoriasPorVendedor.put(v.idUsuario, v.categorias.trim());
            }
            if (productosCargadosVendedor.contains(v.idUsuario)) continue;
            productosCargadosVendedor.add(v.idUsuario);

            executor.execute(() -> {
                List<Producto> locales = db.productoDao().obtenerListaPorVendedor(v.idUsuario);
                if (!locales.isEmpty()) {
                    Set<String> cats = new LinkedHashSet<>();
                    StringBuilder nombres = new StringBuilder();
                    for (Producto p : locales) {
                        if (p.categoria != null && !p.categoria.trim().isEmpty()) cats.add(p.categoria.trim());
                        if (p.nombre != null) nombres.append(p.nombre).append(' ');
                    }
                    runOnUiThread(() -> {
                        if (!cats.isEmpty()) categoriasPorVendedor.put(v.idUsuario, String.join(", ", cats));
                        productosTextoPorVendedor.put(v.idUsuario, nombres.toString().toLowerCase(Locale.ROOT));
                        render();
                    });
                }
            });

            apiService.obtenerProductosVendedor(v.idUsuario).enqueue(new Callback<ProductosResponse>() {
                @Override
                public void onResponse(@NonNull Call<ProductosResponse> call, @NonNull Response<ProductosResponse> response) {
                    if (response.isSuccessful() && response.body() != null && response.body().productos != null) {
                        Set<String> cats = new LinkedHashSet<>();
                        StringBuilder nombres = new StringBuilder();
                        for (ProductoDto p : response.body().productos) {
                            if (p.categoria != null && !p.categoria.trim().isEmpty()) {
                                cats.add(p.categoria.trim());
                            }
                            if (p.nombre != null) {
                                nombres.append(p.nombre).append(' ');
                            }
                        }
                        if (!cats.isEmpty()) {
                            categoriasPorVendedor.put(v.idUsuario, String.join(", ", cats));
                        }
                        if (nombres.length() > 0) {
                            productosTextoPorVendedor.put(v.idUsuario, nombres.toString().toLowerCase(Locale.ROOT));
                        }
                        render();
                    }
                }

                @Override
                public void onFailure(@NonNull Call<ProductosResponse> call, @NonNull Throwable t) {
                    // Ignorar error individual
                }
            });
        }
    }

    private void construirChipsTipos() {
        if (categoryFiltersContainer == null) return;
        categoryFiltersContainer.removeAllViews();

        agregarChipTipo("Todos", null);
        for (TipoVendedorDto tipo : listaTipos) {
            agregarChipTipo(tipo.nombre, tipo.idTipoVendedor);
        }
    }

    private void agregarChipTipo(String nombre, Integer idTipo) {
        Button chip = new Button(this);
        chip.setText(nombre);
        chip.setAllCaps(false);
        chip.setTextSize(11f);
        chip.setTypeface(null, Typeface.BOLD);
        chip.setMinHeight(0);
        chip.setMinimumHeight(0);
        chip.setMinWidth(0);
        chip.setMinimumWidth(0);
        chip.setPadding(dp(14), dp(4), dp(14), dp(4));

        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                LinearLayout.LayoutParams.WRAP_CONTENT, dp(38));
        lp.setMargins(dp(4), 0, dp(4), 0);
        chip.setLayoutParams(lp);

        boolean activa = (idTipo == null && idTipoVendedorSeleccionado == null) ||
                (idTipo != null && idTipo.equals(idTipoVendedorSeleccionado));

        int colorFondo = activa ? getColor(R.color.tamalon_sand_strong) : getColor(R.color.tamalon_surface);
        int colorTexto = activa ? getColor(R.color.tamalon_ink) : getColor(R.color.tamalon_field_text);
        int colorBorde = activa ? getColor(R.color.tamalon_heading_muted) : getColor(R.color.tamalon_line);

        GradientDrawable forma = new GradientDrawable();
        forma.setColor(colorFondo);
        forma.setCornerRadius(dp(20));
        forma.setStroke(dp(1), colorBorde);

        RippleDrawable ripple = new RippleDrawable(
                ColorStateList.valueOf(getColor(R.color.tamalon_sand)), forma, null);
        chip.setBackground(ripple);
        chip.setBackgroundTintList(null);
        chip.setTextColor(colorTexto);
        chip.setElevation(activa ? dp(2) : 0);

        chip.setOnClickListener(v -> {
            idTipoVendedorSeleccionado = idTipo;
            construirChipsTipos();
            cargarVendedoresDeApi();
        });

        categoryFiltersContainer.addView(chip);
    }

    private boolean coincideConFiltros(VendedorListaDto u) {
        String nombreLower = u.nombreCompleto != null ? u.nombreCompleto.toLowerCase(Locale.ROOT) : "";
        String catsStr = categoriasPorVendedor.containsKey(u.idUsuario)
                ? categoriasPorVendedor.get(u.idUsuario)
                : (u.categorias != null ? u.categorias : "");
        String catsLower = catsStr != null ? catsStr.toLowerCase(Locale.ROOT) : "";
        String prodsLower = productosTextoPorVendedor.containsKey(u.idUsuario)
                ? productosTextoPorVendedor.get(u.idUsuario)
                : "";

        if (!filtroTexto.isEmpty()) {
            boolean matchTexto = nombreLower.contains(filtroTexto)
                    || catsLower.contains(filtroTexto)
                    || prodsLower.contains(filtroTexto);
            if (!matchTexto) return false;
        }
        return true;
    }

    private void render() {
        resultsContainer.removeAllViews();
        int count = 0;

        for (VendedorListaDto u : listaVendedores) {
            if (!coincideConFiltros(u)) continue;
            count++;
            final VendedorListaDto vendedorItem = u;
            boolean esFav = favoritosIds.contains(u.idUsuario);

            LinearLayout card = new LinearLayout(this);
            card.setOrientation(LinearLayout.HORIZONTAL);
            card.setGravity(Gravity.CENTER_VERTICAL);
            card.setPadding(dp(14), dp(12), dp(14), dp(12));

            GradientDrawable bg = new GradientDrawable();
            bg.setColor(getColor(R.color.tamalon_surface));
            bg.setCornerRadius(dp(16));
            bg.setStroke(dp(1), getColor(R.color.tamalon_line));
            card.setBackground(bg);

            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
            lp.bottomMargin = dp(10);
            card.setLayoutParams(lp);

            ImageView ivAvatar = new ImageView(this);
            ivAvatar.setBackgroundResource(R.drawable.bg_circle);
            ivAvatar.setClipToOutline(true);
            ImagenPerfil.mostrar(ivAvatar, u.fotoPerfil, this);
            LinearLayout.LayoutParams avatarLp = new LinearLayout.LayoutParams(dp(40), dp(40));
            avatarLp.setMarginEnd(dp(12));
            card.addView(ivAvatar, avatarLp);

            LinearLayout info = new LinearLayout(this);
            info.setOrientation(LinearLayout.VERTICAL);

            TextView tvName = new TextView(this);
            String baseName = u.nombreCompleto == null ? "Puesto de Vendedor" : u.nombreCompleto;
            tvName.setText(esFav ? "♥ " + baseName : baseName);
            tvName.setTextColor(getColor(R.color.tamalon_ink));
            tvName.setTextSize(14f);
            tvName.setTypeface(null, Typeface.BOLD);
            info.addView(tvName);

            TextView tvSub = new TextView(this);
            String cats = categoriasPorVendedor.get(u.idUsuario);
            String especialidad = (cats != null && !cats.isEmpty()) ? cats : "Especialidad de la casa";
            Double distM = distanciaPorVendedor.get(u.idUsuario);
            String distTxt = distM == null ? "" : " · " + formatearDistancia(distM);
            tvSub.setText(especialidad + distTxt + (u.enRuta ? " · En ruta activa" : " · Fuera de ruta"));
            tvSub.setTextColor(getColor(R.color.tamalon_muted));
            tvSub.setTextSize(10f);
            tvSub.setPadding(0, dp(2), 0, 0);
            info.addView(tvSub);

            card.addView(info, new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f));

            Button btnVer = new Button(this);
            btnVer.setText("Detalle");
            btnVer.setAllCaps(false);
            btnVer.setTextSize(10f);
            btnVer.setMinHeight(0);
            btnVer.setMinimumHeight(0);
            btnVer.setPadding(dp(10), dp(4), dp(10), dp(4));
            btnVer.setBackgroundTintList(null);
            GradientDrawable btnBg = new GradientDrawable();
            btnBg.setColor(getColor(R.color.tamalon_surface_strong));
            btnBg.setCornerRadius(dp(12));
            btnBg.setStroke(dp(1), getColor(R.color.tamalon_line));
            btnVer.setBackground(btnBg);
            btnVer.setTextColor(getColor(R.color.tamalon_ink));
            btnVer.setOnClickListener(v -> seleccionarVendedor(vendedorItem));
            card.addView(btnVer);

            card.setOnClickListener(v -> seleccionarVendedor(vendedorItem));
            resultsContainer.addView(card);
        }

        if (tvCountBadge != null) {
            tvCountBadge.setText(count + (count == 1 ? " puesto" : " puestos"));
        }

        emptyState.setVisibility(count == 0 ? View.VISIBLE : View.GONE);
        resultsContainer.setVisibility(count == 0 ? View.GONE : View.VISIBLE);
    }

    private void seleccionarVendedor(VendedorListaDto vendedor) {
        vendedorSeleccionadoActual = vendedor;
        if (selectedCard == null) return;

        if (tvSelectedName != null) {
            tvSelectedName.setText(vendedor.nombreCompleto == null ? "Puesto de Vendedor" : vendedor.nombreCompleto);
        }
        if (ivSelectedAvatar != null) {
            ImagenPerfil.mostrar(ivSelectedAvatar, vendedor.fotoPerfil, this);
        }
        if (tvSelectedStatus != null) {
            tvSelectedStatus.setText(vendedor.enRuta ? "● En ruta activa" : "○ Fuera de ruta");
        }
        if (tvSelectedDesc != null) {
            String cats = categoriasPorVendedor.get(vendedor.idUsuario);
            if (cats != null && !cats.isEmpty()) {
                tvSelectedDesc.setText("Ofrece: " + cats + ". Consulta el catálogo para ver productos disponibles.");
            } else {
                tvSelectedDesc.setText("Puesto seleccionado: Venta de productos tradicionales preparados al día. Consulta el catálogo para ver productos disponibles.");
            }
        }

        actualizarBotonFavorito(vendedor);
        selectedCard.setVisibility(View.VISIBLE);

        if (scrollView != null) {
            scrollView.smoothScrollTo(0, selectedCard.getTop());
        }
    }

    private void actualizarBotonFavorito(VendedorListaDto vendedor) {
        if (btnSelectedFavorite == null || vendedor == null) return;
        boolean esFav = favoritosIds.contains(vendedor.idUsuario);
        btnSelectedFavorite.setBackgroundTintList(null);
        if (esFav) {
            btnSelectedFavorite.setText("Quitar de favoritos");
            GradientDrawable favBg = new GradientDrawable();
            favBg.setColor(getColor(R.color.tamalon_sand_strong));
            favBg.setCornerRadius(dp(12));
            favBg.setStroke(dp(1), getColor(R.color.tamalon_heading_muted));
            btnSelectedFavorite.setBackground(favBg);
            btnSelectedFavorite.setTextColor(getColor(R.color.tamalon_ink));
        } else {
            btnSelectedFavorite.setText("Añadir a favoritos");
            btnSelectedFavorite.setBackgroundResource(R.drawable.bg_surface_card);
            btnSelectedFavorite.setTextColor(getColor(R.color.tamalon_ink));
        }
    }

    private void toggleFavorito(VendedorListaDto vendedor) {
        if (usuarioId < 1) {
            Toast.makeText(this, "No se pudo identificar tu cuenta", Toast.LENGTH_SHORT).show();
            return;
        }

        final boolean yaEsFavorito = favoritosIds.contains(vendedor.idUsuario);
        if (yaEsFavorito) {
            quitarFavorito(vendedor);
        } else {
            if (favoritosIds.size() >= 5) {
                Toast.makeText(this, "Ya alcanzaste el máximo de 5 favoritos", Toast.LENGTH_LONG).show();
                return;
            }
            agregarFavorito(vendedor);
        }
    }

    private void agregarFavorito(VendedorListaDto vendedor) {
        String nombreVendedor = vendedor.nombreCompleto == null ? "Puesto de Vendedor" : vendedor.nombreCompleto;
        favoritosIds.add(vendedor.idUsuario);
        actualizarBotonFavorito(vendedor);
        render();

        SharedPreferences cache = getSharedPreferences("tamalon_fav_cache_" + usuarioId, MODE_PRIVATE);
        SharedPreferences.Editor editor = cache.edit().putString("vendor_" + vendedor.idUsuario, nombreVendedor);
        if (vendedor.fotoPerfil != null && !vendedor.fotoPerfil.trim().isEmpty()) {
            editor.putString("foto_" + vendedor.idUsuario, vendedor.fotoPerfil.trim());
        }
        editor.apply();
        executor.execute(() -> db.favoritoDao().insertar(new Favorito(usuarioId, vendedor.idUsuario)));

        apiService.agregarFavorito(vendedor.idUsuario).enqueue(new Callback<Void>() {
            @Override
            public void onResponse(@NonNull Call<Void> call, @NonNull Response<Void> response) {
                if (response.isSuccessful() || response.code() == 409) {
                    Toast.makeText(ListaVendedoresActivity.this, "Puesto añadido a favoritos", Toast.LENGTH_SHORT).show();
                } else {
                    favoritosIds.remove(vendedor.idUsuario);
                    cache.edit().remove("vendor_" + vendedor.idUsuario).remove("foto_" + vendedor.idUsuario).apply();
                    executor.execute(() -> db.favoritoDao().eliminarPorIds(usuarioId, vendedor.idUsuario));
                    actualizarBotonFavorito(vendedor);
                    render();
                    String err = ApiErrorHelper.parseError(ListaVendedoresActivity.this, null, response);
                    Toast.makeText(ListaVendedoresActivity.this, err, Toast.LENGTH_LONG).show();
                }
            }

            @Override
            public void onFailure(@NonNull Call<Void> call, @NonNull Throwable t) {
                Toast.makeText(ListaVendedoresActivity.this, "Puesto añadido a favoritos", Toast.LENGTH_SHORT).show();
            }
        });
    }

    private void quitarFavorito(VendedorListaDto vendedor) {
        favoritosIds.remove(vendedor.idUsuario);
        actualizarBotonFavorito(vendedor);
        render();

        SharedPreferences cache = getSharedPreferences("tamalon_fav_cache_" + usuarioId, MODE_PRIVATE);
        cache.edit().remove("vendor_" + vendedor.idUsuario).remove("foto_" + vendedor.idUsuario).apply();
        executor.execute(() -> db.favoritoDao().eliminarPorIds(usuarioId, vendedor.idUsuario));

        apiService.eliminarFavorito(vendedor.idUsuario).enqueue(new Callback<Void>() {
            @Override
            public void onResponse(@NonNull Call<Void> call, @NonNull Response<Void> response) {
                if (response.isSuccessful() || response.code() == 404) {
                    Toast.makeText(ListaVendedoresActivity.this, "Puesto quitado de favoritos", Toast.LENGTH_SHORT).show();
                } else {
                    String err = ApiErrorHelper.parseError(ListaVendedoresActivity.this, null, response);
                    Toast.makeText(ListaVendedoresActivity.this, err, Toast.LENGTH_LONG).show();
                }
            }

            @Override
            public void onFailure(@NonNull Call<Void> call, @NonNull Throwable t) {
                Toast.makeText(ListaVendedoresActivity.this, "Puesto quitado de favoritos", Toast.LENGTH_SHORT).show();
            }
        });
    }

    private int dp(float valor) {
        return Math.round(valor * getResources().getDisplayMetrics().density);
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        detenerBusquedaUbicacion();
        executor.shutdown();
    }

    // ===================== Ubicación real del cliente =====================
    private static final int REQ_UBICACION = 2201;
    private static final long UBICACION_MAX_EDAD_MS = 120_000L;
    private Location ubicacionCliente;
    private boolean buscandoUbicacion = false;
    private LocationListener listenerUbicacion;
    private final Handler handlerUbicacion = new Handler(Looper.getMainLooper());
    private final Map<Integer, Double> distanciaPorVendedor = new HashMap<>();
    private final Runnable timeoutUbicacion = () -> {
        if (!buscandoUbicacion) return;
        detenerBusquedaUbicacion();
        mostrarEstadoLista("No pudimos obtener tu ubicación",
                "Sal a un lugar abierto, revisa que el GPS esté activo e inténtalo de nuevo.");
    };

    private long edadMs(Location l) {
        return (SystemClock.elapsedRealtimeNanos() - l.getElapsedRealtimeNanos()) / 1_000_000L;
    }

    private double distanciaDe(int idUsuario) {
        Double d = distanciaPorVendedor.get(idUsuario);
        return d == null ? Double.MAX_VALUE : d;
    }

    private String formatearDistancia(double metros) {
        if (metros < 1000) return String.format(Locale.US, "%.0f m", metros);
        return String.format(Locale.US, "%.1f km", metros / 1000.0);
    }

    /** Vacía la lista y explica por qué (sin ubicación, sin permiso, sin internet...). */
    private void mostrarEstadoLista(String titulo, String detalle) {
        listaVendedores.clear();
        distanciaPorVendedor.clear();
        render();
        TextView t = findViewById(R.id.list_empty_title);
        TextView d = findViewById(R.id.list_empty_hint);
        if (t != null) t.setText(titulo);
        if (d != null) d.setText(detalle);
    }

    private void textosVacioPorDefecto() {
        TextView t = findViewById(R.id.list_empty_title);
        TextView d = findViewById(R.id.list_empty_hint);
        if (t != null) t.setText("No hay vendedores en ruta cerca de ti");
        if (d != null) d.setText("Solo se muestran vendedores con recorrido activo a 3 km o menos. Prueba otra categoría o vuelve más tarde.");
    }

    private void obtenerUbicacionYCargar() {
        if (buscandoUbicacion || isFinishing()) return;
        boolean fine = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED;
        boolean coarse = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
        if (!fine && !coarse) {
            mostrarEstadoLista("Necesitamos tu ubicación",
                    "Permite el acceso a la ubicación para ver los vendedores que están cerca de ti.");
            ActivityCompat.requestPermissions(this,
                    new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION},
                    REQ_UBICACION);
            return;
        }
        LocationManager lm = (LocationManager) getSystemService(LOCATION_SERVICE);
        if (lm == null) {
            mostrarEstadoLista("Ubicación no disponible", "Este dispositivo no permite obtener la ubicación.");
            return;
        }
        boolean gpsActivo = false, redActiva = false;
        try {
            gpsActivo = lm.isProviderEnabled(LocationManager.GPS_PROVIDER);
            redActiva = lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER);
        } catch (Exception e) {
            Log.w(TAG, "No se pudo consultar el estado de los proveedores", e);
        }
        // 1) Último punto conocido, solo si es reciente.
        Location mejor = null;
        for (String p : new String[]{LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER}) {
            if (LocationManager.GPS_PROVIDER.equals(p) && !fine) continue; // GPS exige permiso preciso
            try {
                Location l = lm.getLastKnownLocation(p);
                if (l != null && edadMs(l) <= UBICACION_MAX_EDAD_MS
                        && (mejor == null || l.getAccuracy() < mejor.getAccuracy())) {
                    mejor = l;
                }
            } catch (SecurityException | IllegalArgumentException e) {
                Log.w(TAG, "No se pudo leer la última ubicación de " + p, e);
            }
        }
        if (mejor != null) {
            ubicacionCliente = mejor;
            cargarCercanos(mejor);
            return;
        }
        // 2) Pedir un punto nuevo.
        String proveedor = (gpsActivo && fine) ? LocationManager.GPS_PROVIDER
                : (redActiva ? LocationManager.NETWORK_PROVIDER : null);
        if (proveedor == null) {
            mostrarEstadoLista("Activa tu ubicación", "Enciende el GPS del teléfono para ver los vendedores cercanos.");
            return;
        }
        buscandoUbicacion = true;
        mostrarEstadoLista("Buscando tu ubicación…", "Esto puede tardar unos segundos.");
        listenerUbicacion = new LocationListener() {
            @Override public void onLocationChanged(@NonNull Location loc) {
                detenerBusquedaUbicacion();
                ubicacionCliente = loc;
                cargarCercanos(loc);
            }
            @Override public void onStatusChanged(String provider, int status, Bundle extras) {}
            @Override public void onProviderEnabled(@NonNull String provider) {}
            @Override public void onProviderDisabled(@NonNull String provider) {}
        };
        try {
            lm.requestLocationUpdates(proveedor, 0L, 0f, listenerUbicacion, Looper.getMainLooper());
            handlerUbicacion.postDelayed(timeoutUbicacion, 25_000L);
        } catch (SecurityException | IllegalArgumentException e) {
            buscandoUbicacion = false;
            listenerUbicacion = null;
            mostrarEstadoLista("Necesitamos tu ubicación", "Revisa el permiso de ubicación del teléfono.");
        }
    }

    private void detenerBusquedaUbicacion() {
        handlerUbicacion.removeCallbacks(timeoutUbicacion);
        if (listenerUbicacion != null) {
            try {
                LocationManager lm = (LocationManager) getSystemService(LOCATION_SERVICE);
                if (lm != null) lm.removeUpdates(listenerUbicacion);
            } catch (SecurityException ignored) {
            }
            listenerUbicacion = null;
        }
        buscandoUbicacion = false;
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, @NonNull String[] permissions, @NonNull int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode != REQ_UBICACION) return;
        boolean concedido = false;
        for (int r : grantResults) if (r == PackageManager.PERMISSION_GRANTED) concedido = true;
        if (concedido) {
            obtenerUbicacionYCargar();
        } else {
            mostrarEstadoLista("Sin permiso de ubicación",
                    "Sin ese permiso no podemos mostrar vendedores cercanos. Puedes activarlo en los permisos de Tamalón.");
        }
    }

    private void cargarCercanos(Location loc) {
        String buscarParam = filtroTexto.isEmpty() ? null : filtroTexto;
        apiService.obtenerCercanos(loc.getLatitude(), loc.getLongitude(), AppConfig.RADIO_KM,
                idTipoVendedorSeleccionado, buscarParam).enqueue(new Callback<CercanosResponse>() {
            @Override
            public void onResponse(@NonNull Call<CercanosResponse> call, @NonNull Response<CercanosResponse> response) {
                if (isFinishing() || isDestroyed()) return;
                if (response.isSuccessful() && response.body() != null) {
                    listaVendedores.clear();
                    distanciaPorVendedor.clear();
                    List<VendedorCercanoDto> cerca = response.body().vendedores;
                    if (cerca != null) {
                        for (VendedorCercanoDto c : cerca) {
                            VendedorListaDto v = new VendedorListaDto();
                            v.idUsuario = c.idUsuario;
                            v.nombreCompleto = c.nombreCompleto;
                            v.fotoPerfil = c.fotoPerfil;
                            v.rol = c.rol;
                            v.plan = c.plan;
                            v.enRuta = true; // el servidor solo devuelve vendedores con jornada activa
                            listaVendedores.add(v);
                            distanciaPorVendedor.put(c.idUsuario, c.distanciaM);
                        }
                        Collections.sort(listaVendedores, (a, b) ->
                                Double.compare(distanciaDe(a.idUsuario), distanciaDe(b.idUsuario)));
                    }
                    cargarCategoriasDeVendedores();
                    enriquecerConListaGeneral();
                    textosVacioPorDefecto();
                    render();
                } else {
                    String err = ApiErrorHelper.parseError(ListaVendedoresActivity.this, null, response);
                    mostrarEstadoLista("No pudimos cargar los vendedores", err);
                }
            }

            @Override
            public void onFailure(@NonNull Call<CercanosResponse> call, @NonNull Throwable t) {
                if (isFinishing() || isDestroyed()) return;
                Log.e(TAG, "Error cargando vendedores cercanos", t);
                mostrarEstadoLista("Sin conexión", "Revisa tu internet e inténtalo de nuevo.");
            }
        });
    }

    /** Completa categorías y descripción (el endpoint de cercanos no las trae). */
    private void enriquecerConListaGeneral() {
        if (listaVendedores.isEmpty()) return;
        apiService.obtenerVendedores(idTipoVendedorSeleccionado, null, 1, 50).enqueue(new Callback<VendedoresListaResponse>() {
            @Override
            public void onResponse(@NonNull Call<VendedoresListaResponse> call, @NonNull Response<VendedoresListaResponse> response) {
                if (isFinishing() || isDestroyed()) return;
                if (!response.isSuccessful() || response.body() == null || response.body().vendedores == null) return;
                Map<Integer, VendedorListaDto> porId = new HashMap<>();
                for (VendedorListaDto g : response.body().vendedores) porId.put(g.idUsuario, g);
                for (VendedorListaDto v : listaVendedores) {
                    VendedorListaDto g = porId.get(v.idUsuario);
                    if (g == null) continue;
                    v.categorias = g.categorias;
                    v.descripcion = g.descripcion;
                    if (g.categorias != null && !g.categorias.trim().isEmpty()) {
                        categoriasPorVendedor.put(v.idUsuario, g.categorias.trim());
                    }
                }
                render();
            }

            @Override
            public void onFailure(@NonNull Call<VendedoresListaResponse> call, @NonNull Throwable t) {}
        });
    }
}
