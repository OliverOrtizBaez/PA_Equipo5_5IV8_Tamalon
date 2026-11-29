package com.tamalon.app.ui;

import android.content.Intent;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import androidx.annotation.NonNull;
import androidx.appcompat.app.AlertDialog;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.content.ContextCompat;
import androidx.recyclerview.widget.LinearLayoutManager;
import androidx.recyclerview.widget.RecyclerView;

import com.google.gson.Gson;
import com.google.gson.reflect.TypeToken;
import com.tamalon.app.R;
import com.tamalon.app.data.local.AppDatabase;
import com.tamalon.app.model.Ruta;
import com.tamalon.app.model.Usuario;
import com.tamalon.app.network.ApiClient;
import com.tamalon.app.network.ApiErrorHelper;
import com.tamalon.app.network.ApiService;
import com.tamalon.app.network.CrearRutaRequest;
import com.tamalon.app.network.RutaDto;
import com.tamalon.app.network.RutasResponse;
import com.tamalon.app.network.WaypointDto;
import com.tamalon.app.service.AutenticacionService;
import com.tamalon.app.validation.ResultadoValidacion;
import com.tamalon.app.validation.ValidadorRuta;

import org.osmdroid.config.Configuration;
import org.osmdroid.events.MapEventsReceiver;
import org.osmdroid.tileprovider.tilesource.TileSourceFactory;
import org.osmdroid.util.GeoPoint;
import org.osmdroid.views.MapView;
import org.osmdroid.views.overlay.MapEventsOverlay;
import org.osmdroid.views.overlay.Marker;
import org.osmdroid.views.overlay.Polyline;

import java.lang.reflect.Type;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import retrofit2.Call;
import retrofit2.Callback;
import retrofit2.Response;

/**
 * Gestión de rutas del Vendedor (Tamalon v2).
 * Soporta hora_inicio y hora_fin con validación estricta y manejo de errores del servidor.
 */
public class RutasActivity extends AppCompatActivity {

    private static final String[] DIAS_SEMANA = {
            "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"
    };

    public static class PuntoRuta {
        public double lat;
        public double lng;
        public PuntoRuta() {}
        public PuntoRuta(double lat, double lng) {
            this.lat = lat;
            this.lng = lng;
        }
    }

    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private final Gson gson = new Gson();
    private AppDatabase db;
    private ApiService apiService;
    private int usuarioId = -1;
    private String rol = "vendedor", plan = "gratuito";

    private TextView tvCounter, tvFormTitle, tvPointsInfo, tvFormError;
    private Button btnAdd;
    private View premiumLock, formPanel, emptyState;
    private FrameLayout mapContainer;
    private EditText etName, etHoraInicio, etHoraFin;
    private LinearLayout daysContainer;
    private RecyclerView recycler;
    private RutaAdapter adapter;

    private MapView routeMap;
    private final List<PuntoRuta> puntosEnEdicion = new ArrayList<>();
    private final List<Ruta> rutasActuales = new ArrayList<>();
    private final List<Button> dayButtons = new ArrayList<>();
    private String diaSeleccionado = "";
    private Ruta rutaEnEdicion = null;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_routes);

        db = AppDatabase.getInstance(this);
        apiService = ApiClient.getApiService(this);
        usuarioId = getIntent().getIntExtra("usuario_id", -1);
        if (getIntent().getStringExtra("rol") != null) rol = getIntent().getStringExtra("rol");
        if (getIntent().getStringExtra("plan") != null) plan = getIntent().getStringExtra("plan");

        tvCounter = findViewById(R.id.routes_counter_badge);
        btnAdd = findViewById(R.id.routes_btn_add);
        premiumLock = findViewById(R.id.routes_premium_lock);
        formPanel = findViewById(R.id.routes_form_panel);
        tvFormTitle = findViewById(R.id.routes_form_title);
        tvPointsInfo = findViewById(R.id.routes_points_info);
        mapContainer = findViewById(R.id.routes_map_container);
        etName = findViewById(R.id.routes_form_name);
        etHoraInicio = findViewById(R.id.routes_form_hora_inicio);
        etHoraFin = findViewById(R.id.routes_form_hora_fin);
        daysContainer = findViewById(R.id.routes_days_container);
        tvFormError = findViewById(R.id.routes_form_error);
        recycler = findViewById(R.id.routes_recycler);
        emptyState = findViewById(R.id.routes_empty_state);

        recycler.setLayoutManager(new LinearLayoutManager(this));
        adapter = new RutaAdapter();
        recycler.setAdapter(adapter);

        if (btnAdd != null) {
            btnAdd.setBackgroundTintList(null);
            btnAdd.setOnClickListener(v -> abrirFormularioNueva());
        }
        View btnUpgrade = findViewById(R.id.routes_btn_upgrade);
        if (btnUpgrade != null) {
            if (btnUpgrade instanceof Button) ((Button) btnUpgrade).setBackgroundTintList(null);
            btnUpgrade.setOnClickListener(v -> {
                Intent i = new Intent(this, PagoActivity.class);
                i.putExtra("usuario_id", usuarioId);
                i.putExtra("rol", rol);
                startActivity(i);
            });
        }
        View btnUndo = findViewById(R.id.routes_btn_undo_point);
        if (btnUndo != null) {
            if (btnUndo instanceof Button) ((Button) btnUndo).setBackgroundTintList(null);
            btnUndo.setOnClickListener(v -> {
                if (!puntosEnEdicion.isEmpty()) {
                    puntosEnEdicion.remove(puntosEnEdicion.size() - 1);
                    redibujarMapaTrazado();
                }
            });
        }
        View btnClear = findViewById(R.id.routes_btn_clear_points);
        if (btnClear != null) {
            if (btnClear instanceof Button) ((Button) btnClear).setBackgroundTintList(null);
            btnClear.setOnClickListener(v -> {
                puntosEnEdicion.clear();
                redibujarMapaTrazado();
            });
        }
        View btnSave = findViewById(R.id.routes_form_save);
        if (btnSave != null) {
            if (btnSave instanceof Button) ((Button) btnSave).setBackgroundTintList(null);
            btnSave.setOnClickListener(v -> guardarRuta());
        }
        View btnCancel = findViewById(R.id.routes_form_cancel);
        if (btnCancel != null) {
            if (btnCancel instanceof Button) ((Button) btnCancel).setBackgroundTintList(null);
            btnCancel.setOnClickListener(v -> cerrarFormulario());
        }

        View btnBack = findViewById(R.id.routes_btn_back);
        if (btnBack != null) btnBack.setOnClickListener(v -> finish());

        BottomNavigation.configurar(this, findViewById(android.R.id.content), usuarioId, rol, plan);

        construirBotonesDias();
        sincronizarUsuarioYcargarRutas();
    }

    private void sincronizarUsuarioYcargarRutas() {
        new AutenticacionService(this).obtenerUsuarioActivo(new AutenticacionService.Callback<Usuario>() {
            @Override
            public void onExito(Usuario u) {
                runOnUiThread(() -> {
                    usuarioId = u.id;
                    if (u.rol != null) rol = u.rol;
                    if (u.plan != null) plan = u.plan;
                    BottomNavigation.configurar(RutasActivity.this, findViewById(android.R.id.content), usuarioId, rol, plan);
                    cargarRutasDesdeServidor();
                });
            }

            @Override
            public void onError(String m) {
                runOnUiThread(() -> cargarRutasDesdeRoom());
            }
        });
    }

    private void cargarRutasDesdeServidor() {
        apiService.obtenerMisRutas().enqueue(new Callback<RutasResponse>() {
            @Override
            public void onResponse(@NonNull Call<RutasResponse> call, @NonNull Response<RutasResponse> response) {
                if (response.isSuccessful() && response.body() != null && response.body().rutas != null) {
                    List<RutaDto> serverList = response.body().rutas;
                    executor.execute(() -> {
                        rutasActuales.clear();
                        for (RutaDto dto : serverList) {
                            String horario = dto.horario;
                            if ((horario == null || horario.isEmpty()) && dto.horaInicio != null && dto.horaFin != null) {
                                horario = dto.horaInicio + " a " + dto.horaFin;
                            }
                            String jsonPts = gson.toJson(dto.waypoints != null ? dto.waypoints : new ArrayList<>());
                            Ruta r = new Ruta(usuarioId, dto.nombre, dto.diaSemana, horario, jsonPts);
                            r.remoteId = dto.idRuta;
                            r.estado = dto.estado != null ? dto.estado : "Activa";
                            rutasActuales.add(r);
                            db.rutaDao().insertar(r);
                        }
                        runOnUiThread(() -> actualizarVistaLista());
                    });
                } else {
                    cargarRutasDesdeRoom();
                }
            }

            @Override
            public void onFailure(@NonNull Call<RutasResponse> call, @NonNull Throwable t) {
                cargarRutasDesdeRoom();
            }
        });
    }

    private void cargarRutasDesdeRoom() {
        if (usuarioId < 1) return;
        executor.execute(() -> {
            List<Ruta> lista = db.rutaDao().obtenerPorVendedor(usuarioId);
            runOnUiThread(() -> {
                rutasActuales.clear();
                rutasActuales.addAll(lista);
                actualizarVistaLista();
            });
        });
    }

    private void actualizarVistaLista() {
        boolean esPrem = "premium".equalsIgnoreCase(plan);
        int maxRutas = esPrem ? ValidadorRuta.RUTAS_MAX_PREMIUM : ValidadorRuta.RUTAS_MAX_GRATUITO;

        if (tvCounter != null) {
            tvCounter.setText(rutasActuales.size() + " de " + maxRutas + " rutas");
        }

        adapter.setItems(rutasActuales);
        if (emptyState != null) {
            emptyState.setVisibility(rutasActuales.isEmpty() ? View.VISIBLE : View.GONE);
        }
        if (recycler != null) {
            recycler.setVisibility(rutasActuales.isEmpty() ? View.GONE : View.VISIBLE);
        }
    }

    private int limiteRutas() {
        return "premium".equalsIgnoreCase(plan) ? ValidadorRuta.RUTAS_MAX_PREMIUM : ValidadorRuta.RUTAS_MAX_GRATUITO;
    }

    private void construirBotonesDias() {
        if (daysContainer == null) return;
        daysContainer.removeAllViews();
        dayButtons.clear();

        for (String dia : DIAS_SEMANA) {
            Button btn = new Button(this);
            btn.setText(dia);
            btn.setAllCaps(false);
            btn.setTextSize(10.5f);
            btn.setTypeface(null, Typeface.BOLD);
            btn.setMinHeight(0);
            btn.setMinimumHeight(0);
            btn.setMinWidth(0);
            btn.setMinimumWidth(0);
            btn.setPadding(dp(12), dp(6), dp(12), dp(6));

            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT, dp(38));
            lp.setMargins(0, 0, dp(6), 0);
            btn.setLayoutParams(lp);

            actualizarEstiloBotonDia(btn, dia);
            btn.setOnClickListener(v -> {
                diaSeleccionado = dia;
                actualizarBotonesDias();
                if (tvFormError != null) tvFormError.setVisibility(View.GONE);
            });

            dayButtons.add(btn);
            daysContainer.addView(btn);
        }
    }

    private void actualizarBotonesDias(Button btn, String dia) {
        boolean sel = dia.equalsIgnoreCase(diaSeleccionado);
        int bgCol = sel ? getColor(R.color.tamalon_sand_strong) : getColor(R.color.tamalon_surface);
        int txtCol = sel ? getColor(R.color.tamalon_ink) : getColor(R.color.tamalon_field_text);
        int strokeCol = sel ? getColor(R.color.tamalon_heading_muted) : getColor(R.color.tamalon_line);

        GradientDrawable d = new GradientDrawable();
        d.setColor(bgCol);
        d.setCornerRadius(dp(18));
        d.setStroke(dp(1), strokeCol);
        btn.setBackground(d);
        btn.setBackgroundTintList(null);
        btn.setTextColor(txtCol);
    }

    private void actualizarBotonesDias() {
        for (int i = 0; i < dayButtons.size(); i++) {
            actualizarEstiloBotonDia(dayButtons.get(i), DIAS_SEMANA[i]);
        }
    }

    private void actualizarEstiloBotonDia(Button btn, String dia) {
        actualizarBotonesDias(btn, dia);
    }

    private void inicializarMapaTrazado() {
        if (routeMap != null) return;
        Configuration.getInstance().setUserAgentValue(getPackageName());
        routeMap = new MapView(this);
        routeMap.setTileSource(TileSourceFactory.MAPNIK);
        routeMap.setMultiTouchControls(true);
        routeMap.getController().setZoom(16.0);
        routeMap.getController().setCenter(new GeoPoint(19.4326, -99.1332));

        MapEventsReceiver receiver = new MapEventsReceiver() {
            @Override public boolean singleTapConfirmedHelper(GeoPoint p) {
                puntosEnEdicion.add(new PuntoRuta(p.getLatitude(), p.getLongitude()));
                redibujarMapaTrazado();
                return true;
            }
            @Override public boolean longPressHelper(GeoPoint p) { return false; }
        };
        routeMap.getOverlays().add(new MapEventsOverlay(receiver));

        mapContainer.removeAllViews();
        mapContainer.addView(routeMap, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
    }

    private void redibujarMapaTrazado() {
        if (routeMap == null) return;
        List<org.osmdroid.views.overlay.Overlay> overlays = routeMap.getOverlays();
        overlays.removeIf(o -> o instanceof Marker || o instanceof Polyline);

        List<GeoPoint> geoPoints = new ArrayList<>();
        for (int i = 0; i < puntosEnEdicion.size(); i++) {
            PuntoRuta pt = puntosEnEdicion.get(i);
            GeoPoint gp = new GeoPoint(pt.lat, pt.lng);
            geoPoints.add(gp);

            Marker m = new Marker(routeMap);
            m.setPosition(gp);
            m.setTitle("Punto " + (i + 1));
            m.setAnchor(Marker.ANCHOR_CENTER, Marker.ANCHOR_BOTTOM);
            routeMap.getOverlays().add(m);
        }

        if (geoPoints.size() > 1) {
            Polyline line = new Polyline(routeMap);
            line.setPoints(geoPoints);
            line.getOutlinePaint().setColor(0xFF8B4513);
            line.getOutlinePaint().setStrokeWidth(6f);
            routeMap.getOverlays().add(line);
        }

        if (!geoPoints.isEmpty() && routeMap.getController() != null) {
            routeMap.getController().setCenter(geoPoints.get(geoPoints.size() - 1));
        }

        routeMap.invalidate();
        if (tvPointsInfo != null) {
            tvPointsInfo.setText(puntosEnEdicion.size() + " waypoints trazados (mín. 2, máx. 50)");
        }
    }

    private void abrirFormularioNueva() {
        if (rutasActuales.size() >= limiteRutas()) {
            Toast.makeText(this, "Límite alcanzado: máximo " + limiteRutas() + " rutas permitidas.", Toast.LENGTH_LONG).show();
            return;
        }
        rutaEnEdicion = null;
        if (tvFormTitle != null) tvFormTitle.setText("Trazar nueva ruta");
        if (etName != null) etName.setText("");
        if (etHoraInicio != null) etHoraInicio.setText("08:00");
        if (etHoraFin != null) etHoraFin.setText("18:00");
        diaSeleccionado = "";
        puntosEnEdicion.clear();
        actualizarBotonesDias();
        if (tvFormError != null) tvFormError.setVisibility(View.GONE);
        if (formPanel != null) formPanel.setVisibility(View.VISIBLE);
        inicializarMapaTrazado();
        redibujarMapaTrazado();
    }

    private void abrirFormularioEditar(Ruta ruta) {
        rutaEnEdicion = ruta;
        if (tvFormTitle != null) tvFormTitle.setText("Editar ruta");
        if (etName != null) etName.setText(ruta.nombre);
        if (ruta.horario != null && ruta.horario.contains(" a ")) {
            String[] parts = ruta.horario.split(" a ", 2);
            if (etHoraInicio != null) etHoraInicio.setText(parts[0].trim());
            if (etHoraFin != null) etHoraFin.setText(parts[1].trim());
        } else {
            if (etHoraInicio != null) etHoraInicio.setText("08:00");
            if (etHoraFin != null) etHoraFin.setText("18:00");
        }
        diaSeleccionado = ruta.diaSemana;
        puntosEnEdicion.clear();
        puntosEnEdicion.addAll(parsearPuntos(ruta.puntosJson));
        actualizarBotonesDias();
        if (tvFormError != null) tvFormError.setVisibility(View.GONE);
        if (formPanel != null) formPanel.setVisibility(View.VISIBLE);
        inicializarMapaTrazado();
        redibujarMapaTrazado();
    }

    private void cerrarFormulario() {
        rutaEnEdicion = null;
        if (formPanel != null) formPanel.setVisibility(View.GONE);
        if (tvFormError != null) tvFormError.setVisibility(View.GONE);
    }

    private void guardarRuta() {
        String nombre = etName != null ? etName.getText().toString().trim() : "";
        String horaInicio = etHoraInicio != null ? etHoraInicio.getText().toString().trim() : "08:00";
        String horaFin = etHoraFin != null ? etHoraFin.getText().toString().trim() : "18:00";

        if (nombre.isEmpty()) {
            mostrarErrorForm("Escribe un nombre para la ruta.");
            return;
        }
        if (!horaInicio.matches("^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$") || !horaFin.matches("^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$")) {
            mostrarErrorForm("Formato de hora inválido. Usa HH:mm (ej. 08:00).");
            return;
        }
        try {
            String[] iniParts = horaInicio.split(":");
            String[] finParts = horaFin.split(":");
            int iniMin = Integer.parseInt(iniParts[0]) * 60 + Integer.parseInt(iniParts[1]);
            int finMin = Integer.parseInt(finParts[0]) * 60 + Integer.parseInt(finParts[1]);
            if (finMin <= iniMin) {
                mostrarErrorForm("La hora de fin debe ser posterior a la de inicio.");
                return;
            }
        } catch (Exception e) {
            mostrarErrorForm("Formato de hora inválido.");
            return;
        }

        ResultadoValidacion rDia = ValidadorRuta.validarDiaSeleccionado(diaSeleccionado);
        if (!rDia.esValido()) {
            mostrarErrorForm("Selecciona un día de la semana.");
            return;
        }
        boolean conflicto = false;
        for (Ruta r : rutasActuales) {
            if (r.diaSemana.equalsIgnoreCase(diaSeleccionado) && (rutaEnEdicion == null || r.id != rutaEnEdicion.id)) {
                conflicto = true;
                break;
            }
        }
        if (conflicto) {
            mostrarErrorForm("Ya existe una ruta asignada para el día " + diaSeleccionado + ".");
            return;
        }
        ResultadoValidacion rPts = ValidadorRuta.validarCantidadPuntos(puntosEnEdicion.size());
        if (!rPts.esValido()) {
            mostrarErrorForm(rPts.getMensajeErrorResId());
            return;
        }
        if (rutaEnEdicion == null && rutasActuales.size() >= limiteRutas()) {
            mostrarErrorForm("Límite alcanzado: máximo " + limiteRutas() + " rutas permitidas.");
            return;
        }

        String jsonPuntos = gson.toJson(puntosEnEdicion);
        List<WaypointDto> waypoints = new ArrayList<>();
        for (int i = 0; i < puntosEnEdicion.size(); i++) {
            PuntoRuta pt = puntosEnEdicion.get(i);
            waypoints.add(new WaypointDto(i + 1, pt.lat, pt.lng));
        }
        String horario = horaInicio + " a " + horaFin;
        CrearRutaRequest req = new CrearRutaRequest(nombre, diaSeleccionado, horaInicio, horaFin, "Activa", waypoints);

        if (rutaEnEdicion != null) {
            if (rutaEnEdicion.remoteId > 0) {
                apiService.actualizarRuta(rutaEnEdicion.remoteId, req).enqueue(new Callback<RutaDto>() {
                    @Override public void onResponse(@NonNull Call<RutaDto> call, @NonNull Response<RutaDto> response) {
                        if (response.isSuccessful() && response.body() != null) {
                            guardarRutaLocal(nombre, horario, jsonPuntos, rutaEnEdicion.remoteId);
                        } else {
                            String err = ApiErrorHelper.parseError(RutasActivity.this, null, response);
                            mostrarErrorForm(err);
                        }
                    }
                    @Override public void onFailure(@NonNull Call<RutaDto> call, @NonNull Throwable t) {
                        String err = ApiErrorHelper.parseError(RutasActivity.this, t, null);
                        mostrarErrorForm(err);
                    }
                });
            } else {
                apiService.crearRuta(req).enqueue(new Callback<RutaDto>() {
                    @Override public void onResponse(@NonNull Call<RutaDto> call, @NonNull Response<RutaDto> response) {
                        if (response.isSuccessful() && response.body() != null) {
                            guardarRutaLocal(nombre, horario, jsonPuntos, response.body().idRuta);
                        } else {
                            String err = ApiErrorHelper.parseError(RutasActivity.this, null, response);
                            mostrarErrorForm(err);
                        }
                    }
                    @Override public void onFailure(@NonNull Call<RutaDto> call, @NonNull Throwable t) {
                        String err = ApiErrorHelper.parseError(RutasActivity.this, t, null);
                        mostrarErrorForm(err);
                    }
                });
            }
        } else {
            apiService.crearRuta(req).enqueue(new Callback<RutaDto>() {
                @Override public void onResponse(@NonNull Call<RutaDto> call, @NonNull Response<RutaDto> response) {
                    if (response.isSuccessful() && response.body() != null) {
                        guardarRutaLocal(nombre, horario, jsonPuntos, response.body().idRuta);
                    } else {
                        String err = ApiErrorHelper.parseError(RutasActivity.this, null, response);
                        mostrarErrorForm(err);
                    }
                }
                @Override public void onFailure(@NonNull Call<RutaDto> call, @NonNull Throwable t) {
                    String err = ApiErrorHelper.parseError(RutasActivity.this, t, null);
                    mostrarErrorForm(err);
                }
            });
        }
    }

    private void guardarRutaLocal(String nombre, String horario, String jsonPuntos, int remoteId) {
        executor.execute(() -> {
            if (rutaEnEdicion != null) {
                rutaEnEdicion.nombre = nombre;
                rutaEnEdicion.diaSemana = diaSeleccionado;
                rutaEnEdicion.horario = horario;
                rutaEnEdicion.puntosJson = jsonPuntos;
                if (remoteId > 0) rutaEnEdicion.remoteId = remoteId;
                db.rutaDao().actualizar(rutaEnEdicion);
            } else {
                Ruta nueva = new Ruta(usuarioId, nombre, diaSeleccionado, horario, jsonPuntos);
                nueva.remoteId = remoteId;
                db.rutaDao().insertar(nueva);
            }
            runOnUiThread(() -> {
                cerrarFormulario();
                Toast.makeText(this, "Ruta guardada", Toast.LENGTH_SHORT).show();
                cargarRutasDesdeServidor();
            });
        });
    }

    private void mostrarErrorForm(String msg) {
        if (tvFormError != null) {
            tvFormError.setText(msg);
            tvFormError.setVisibility(View.VISIBLE);
        }
    }

    private List<PuntoRuta> parsearPuntos(String json) {
        if (json == null || json.isEmpty()) return new ArrayList<>();
        try {
            Type listType = new TypeToken<List<PuntoRuta>>(){}.getType();
            return gson.fromJson(json, listType);
        } catch (Exception e) {
            return new ArrayList<>();
        }
    }

    private int dp(float valor) {
        return Math.round(valor * getResources().getDisplayMetrics().density);
    }

    @Override
    protected void onDestroy() {
        super.onDestroy();
        executor.shutdown();
    }

    private class RutaAdapter extends RecyclerView.Adapter<RutaAdapter.ViewHolder> {
        private final List<Ruta> items = new ArrayList<>();

        public void setItems(List<Ruta> list) {
            items.clear();
            if (list != null) items.addAll(list);
            notifyDataSetChanged();
        }

        @NonNull
        @Override
        public ViewHolder onCreateViewHolder(@NonNull ViewGroup parent, int viewType) {
            LinearLayout card = new LinearLayout(RutasActivity.this);
            card.setOrientation(LinearLayout.VERTICAL);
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
            return new ViewHolder(card);
        }

        @Override
        public void onBindViewHolder(@NonNull ViewHolder holder, int position) {
            Ruta r = items.get(position);
            holder.tvName.setText(r.nombre + " (" + r.diaSemana + ")");
            holder.tvSchedule.setText(r.horario != null ? r.horario : "");
            holder.btnEdit.setOnClickListener(v -> abrirFormularioEditar(r));
            holder.btnDelete.setOnClickListener(v -> confirmarEliminar(r));
        }

        @Override
        public int getItemCount() {
            return items.size();
        }

        class ViewHolder extends RecyclerView.ViewHolder {
            TextView tvName, tvSchedule;
            Button btnEdit, btnDelete;

            ViewHolder(LinearLayout root) {
                super(root);
                tvName = new TextView(RutasActivity.this);
                tvName.setTextColor(getColor(R.color.tamalon_ink));
                tvName.setTextSize(14f);
                tvName.setTypeface(null, Typeface.BOLD);
                root.addView(tvName);

                tvSchedule = new TextView(RutasActivity.this);
                tvSchedule.setTextColor(getColor(R.color.tamalon_muted));
                tvSchedule.setTextSize(10.5f);
                tvSchedule.setPadding(0, dp(2), 0, dp(8));
                root.addView(tvSchedule);

                LinearLayout actions = new LinearLayout(RutasActivity.this);
                actions.setOrientation(LinearLayout.HORIZONTAL);

                btnEdit = new Button(RutasActivity.this);
                btnEdit.setText("Editar");
                btnEdit.setAllCaps(false);
                btnEdit.setTextSize(10f);
                btnEdit.setMinHeight(0);
                btnEdit.setMinimumHeight(0);
                btnEdit.setPadding(dp(10), dp(4), dp(10), dp(4));
                btnEdit.setBackgroundTintList(null);
                GradientDrawable b1 = new GradientDrawable();
                b1.setColor(getColor(R.color.tamalon_surface_strong));
                b1.setCornerRadius(dp(10));
                b1.setStroke(dp(1), getColor(R.color.tamalon_line));
                btnEdit.setBackground(b1);
                btnEdit.setTextColor(getColor(R.color.tamalon_ink));

                btnDelete = new Button(RutasActivity.this);
                btnDelete.setText("Eliminar");
                btnDelete.setAllCaps(false);
                btnDelete.setTextSize(10f);
                btnDelete.setMinHeight(0);
                btnDelete.setMinimumHeight(0);
                btnDelete.setPadding(dp(10), dp(4), dp(10), dp(4));
                btnDelete.setBackgroundTintList(null);
                GradientDrawable b2 = new GradientDrawable();
                b2.setColor(getColor(R.color.tamalon_surface_strong));
                b2.setCornerRadius(dp(10));
                b2.setStroke(dp(1), getColor(R.color.tamalon_line));
                btnDelete.setBackground(b2);
                btnDelete.setTextColor(getColor(R.color.tamalon_error));

                LinearLayout.LayoutParams lpBtn = new LinearLayout.LayoutParams(
                        LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
                lpBtn.setMarginEnd(dp(8));
                actions.addView(btnEdit, lpBtn);
                actions.addView(btnDelete);
                root.addView(actions);
            }
        }
    }

    private void confirmarEliminar(Ruta r) {
        new AlertDialog.Builder(this)
                .setTitle("Eliminar ruta")
                .setMessage("¿Eliminar la ruta \"" + r.nombre + "\"?")
                .setNegativeButton("Cancelar", null)
                .setPositiveButton("Eliminar", (dialog, which) -> {
                    if (r.remoteId > 0) {
                        apiService.eliminarRuta(r.remoteId).enqueue(new Callback<Void>() {
                            @Override public void onResponse(@NonNull Call<Void> call, @NonNull Response<Void> response) {
                                eliminarRutaLocal(r);
                            }
                            @Override public void onFailure(@NonNull Call<Void> call, @NonNull Throwable t) {
                                eliminarRutaLocal(r);
                            }
                        });
                    } else {
                        eliminarRutaLocal(r);
                    }
                })
                .show();
    }

    private void eliminarRutaLocal(Ruta r) {
        executor.execute(() -> {
            if (r.id > 0) db.rutaDao().eliminarPorId(r.id);
            runOnUiThread(() -> {
                Toast.makeText(this, "Ruta eliminado", Toast.LENGTH_SHORT).show();
                cargarRutasDesdeServidor();
            });
        });
    }
}
