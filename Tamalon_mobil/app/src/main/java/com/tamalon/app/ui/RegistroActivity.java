package com.tamalon.app.ui;

import android.content.Intent;
import android.os.Bundle;
import android.text.SpannableStringBuilder;
import android.text.Spanned;
import android.text.TextPaint;
import android.text.method.LinkMovementMethod;
import android.text.style.ClickableSpan;
import android.view.View;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.*;
import androidx.annotation.NonNull;
import androidx.appcompat.app.AlertDialog;
import androidx.appcompat.app.AppCompatActivity;
import com.tamalon.app.R;
import com.tamalon.app.model.Usuario;
import com.tamalon.app.network.ApiClient;
import com.tamalon.app.network.TipoVendedorDto;
import com.tamalon.app.service.AutenticacionService;
import java.util.ArrayList;
import java.util.List;
import retrofit2.Call;
import retrofit2.Callback;
import retrofit2.Response;

/**
 * Pantalla de registro de nueva cuenta (Tamalon v2).
 * Incluye campos separados de Nombre y Apellidos, y selector de tipo de vendedor.
 */
public class RegistroActivity extends AppCompatActivity {

    private EditText etNombre, etApellidos, etCorreo, etPassword, etConfirm;
    private RadioGroup rgRol;
    private RadioButton rbCliente, rbVendedor;
    private Spinner spinnerTipoVendedor;
    private CheckBox chkTerminos;
    private Button btnCrear, btnVolver;
    private TextView tvError, tvLegalLinks;
    private AutenticacionService authService;
    private final List<TipoVendedorDto> listaTipos = new ArrayList<>();

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_register);

        authService = new AutenticacionService(this);

        etNombre   = findViewById(R.id.register_nombre);
        etApellidos = findViewById(R.id.register_apellidos);
        etCorreo   = findViewById(R.id.register_email);
        etPassword = findViewById(R.id.register_password);
        etConfirm  = findViewById(R.id.register_confirm_password);
        rgRol = findViewById(R.id.register_rol);
        rbCliente  = findViewById(R.id.register_rol_cliente);
        rbVendedor = findViewById(R.id.register_rol_vendedor);
        spinnerTipoVendedor = findViewById(R.id.register_tipo_vendedor_spinner);
        chkTerminos = findViewById(R.id.register_terms);
        btnCrear   = findViewById(R.id.register_submit);
        btnVolver  = findViewById(R.id.back_to_login);
        tvError    = findViewById(R.id.register_error);
        tvLegalLinks = findViewById(R.id.register_legal_links);

        configurarEnlacesLegales();
        cargarTiposVendedor();

        rgRol.setOnCheckedChangeListener((group, checkedId) -> {
            if (checkedId == R.id.register_rol_vendedor) {
                spinnerTipoVendedor.setVisibility(View.VISIBLE);
            } else {
                spinnerTipoVendedor.setVisibility(View.GONE);
            }
        });

        btnCrear.setOnClickListener(v -> intentarRegistro());
        btnVolver.setOnClickListener(v -> finish());
    }

    private void cargarTiposVendedor() {
        ApiClient.getApiService(this).obtenerTiposVendedor().enqueue(new Callback<List<TipoVendedorDto>>() {
            @Override
            public void onResponse(@NonNull Call<List<TipoVendedorDto>> call, @NonNull Response<List<TipoVendedorDto>> response) {
                if (response.isSuccessful() && response.body() != null) {
                    listaTipos.clear();
                    listaTipos.addAll(response.body());
                    List<String> nombres = new ArrayList<>();
                    for (TipoVendedorDto t : listaTipos) {
                        nombres.add(t.nombre);
                    }
                    ArrayAdapter<String> adapter = new ArrayAdapter<>(RegistroActivity.this, android.R.layout.simple_spinner_dropdown_item, nombres);
                    spinnerTipoVendedor.setAdapter(adapter);
                }
            }

            @Override
            public void onFailure(@NonNull Call<List<TipoVendedorDto>> call, @NonNull Throwable t) {
                // Silently ignore or retry
            }
        });
    }

    private void configurarEnlacesLegales() {
        if (tvLegalLinks == null) return;
        String terminos = "Términos y condiciones";
        String separador = "   ·   ";
        String privacidad = "Aviso de privacidad";
        SpannableStringBuilder texto = new SpannableStringBuilder(terminos + separador + privacidad);
        texto.setSpan(new ClickableSpan() {
            @Override public void onClick(View widget) {
                mostrarDocumento("Términos y condiciones", "file:///android_asset/terminos.html");
            }
            @Override public void updateDrawState(TextPaint ds) {
                super.updateDrawState(ds);
                ds.setColor(getColor(R.color.tamalon_field_text));
                ds.setUnderlineText(true);
            }
        }, 0, terminos.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        int inicioPrivacidad = terminos.length() + separador.length();
        texto.setSpan(new ClickableSpan() {
            @Override public void onClick(View widget) {
                mostrarDocumento("Aviso de privacidad", "file:///android_asset/aviso_privacidad.html");
            }
            @Override public void updateDrawState(TextPaint ds) {
                super.updateDrawState(ds);
                ds.setColor(getColor(R.color.tamalon_field_text));
                ds.setUnderlineText(true);
            }
        }, inicioPrivacidad, texto.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        tvLegalLinks.setText(texto);
        tvLegalLinks.setTextColor(getColor(R.color.tamalon_field_text));
        tvLegalLinks.setHighlightColor(getColor(R.color.tamalon_sand));
        tvLegalLinks.setMovementMethod(LinkMovementMethod.getInstance());
        tvLegalLinks.setLinksClickable(true);
    }

    private void mostrarDocumento(String titulo, String urlLocal) {
        WebView webView = new WebView(this);
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(false);
        settings.setDomStorageEnabled(false);
        webView.setBackgroundColor(getColor(R.color.tamalon_surface));
        webView.setWebViewClient(new WebViewClient());
        webView.loadUrl(urlLocal);
        int ancho = (int) (getResources().getDisplayMetrics().density * 320);
        int alto = (int) (getResources().getDisplayMetrics().density * 460);
        AlertDialog dialogo = new AlertDialog.Builder(this)
                .setTitle(titulo)
                .setView(webView)
                .setPositiveButton("Cerrar", (dialog, which) -> dialog.dismiss())
                .create();
        dialogo.setOnDismissListener(dialog -> webView.destroy());
        dialogo.show();
        if (dialogo.getWindow() != null) {
            dialogo.getWindow().setLayout(ancho, alto);
        }
    }

    private void intentarRegistro() {
        String nombre   = etNombre != null ? etNombre.getText().toString() : "";
        String apellidos = etApellidos != null ? etApellidos.getText().toString() : "";
        String correo   = etCorreo.getText().toString();
        String password = etPassword.getText().toString();
        String confirm  = etConfirm.getText().toString();
        String rol      = rbVendedor.isChecked() ? "vendedor" : rbCliente.isChecked() ? "cliente" : null;
        boolean terminos = chkTerminos.isChecked();

        Integer idTipoVendedor = null;
        if ("vendedor".equalsIgnoreCase(rol) && spinnerTipoVendedor.getSelectedItemPosition() >= 0 && !listaTipos.isEmpty()) {
            idTipoVendedor = listaTipos.get(spinnerTipoVendedor.getSelectedItemPosition()).idTipoVendedor;
        }

        mostrarCargando(true);
        ocultarError();

        authService.registrar(nombre, apellidos, correo, password, confirm, rol, idTipoVendedor, terminos,
                new AutenticacionService.Callback<Usuario>() {
                    @Override public void onExito(Usuario usuario) {
                        runOnUiThread(() -> {
                            mostrarCargando(false);
                            abrirMapa(usuario);
                        });
                    }
                    @Override public void onError(String mensajeResId) {
                        runOnUiThread(() -> {
                            mostrarCargando(false);
                            mostrarError(resolverString(mensajeResId));
                        });
                    }
                });
    }

    private void abrirMapa(Usuario usuario) {
        Intent intent = new Intent(this, MapaActivity.class);
        intent.putExtra("usuario_id", usuario.id);
        intent.putExtra("rol", usuario.rol);
        intent.putExtra("plan", usuario.plan);
        intent.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_NEW_TASK);
        startActivity(intent);
        finishAffinity();
    }

    private String resolverString(String resIdNombre) {
        int id = getResources().getIdentifier(resIdNombre, "string", getPackageName());
        return id != 0 ? getString(id) : resIdNombre;
    }

    private void mostrarCargando(boolean cargando) {
        btnCrear.setEnabled(!cargando);
        btnCrear.setText(cargando
                ? getString(R.string.register_loading)
                : getString(R.string.register_button));
    }

    private void mostrarError(String mensaje) {
        tvError.setText(mensaje);
        tvError.setVisibility(View.VISIBLE);
    }

    private void ocultarError() {
        tvError.setVisibility(View.GONE);
    }
}
