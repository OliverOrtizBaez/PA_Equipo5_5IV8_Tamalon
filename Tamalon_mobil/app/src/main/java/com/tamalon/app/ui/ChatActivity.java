package com.tamalon.app.ui;

import android.content.Intent;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.EditText;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatActivity;
import androidx.recyclerview.widget.LinearLayoutManager;
import androidx.recyclerview.widget.RecyclerView;

import com.tamalon.app.R;
import com.tamalon.app.network.ApiClient;
import com.tamalon.app.network.ApiErrorHelper;
import com.tamalon.app.network.ApiService;
import com.tamalon.app.network.ChatEnviarMensajeRequest;
import com.tamalon.app.network.ChatEnviarMensajeResponse;
import com.tamalon.app.network.ChatMensajeDto;
import com.tamalon.app.network.ChatMensajesResponse;
import com.tamalon.app.network.SesionSocket;
import com.tamalon.app.service.AutenticacionService;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

import retrofit2.Call;
import retrofit2.Callback;
import retrofit2.Response;

/**
 * Pantalla de Chat individual (Tamalon v2).
 * Permite leer y enviar mensajes de texto en tiempo real sincronizados por HTTP y WebSocket.
 */
public class ChatActivity extends AppCompatActivity implements SesionSocket.ChatNotificationListener {

    private ApiService apiService;
    private AutenticacionService authService;
    private int idConversacion = -1;
    private String contraparteNombre = "Chat";
    private String contraparteFoto = "";

    private RecyclerView recyclerView;
    private EditText etInput;
    private Button btnSend, btnBack;
    private ProgressBar progressBar;
    private ImageView ivAvatar;
    private ChatAdapter adapter;
    private long solicitudMensajes = 0;

    static void ordenarMensajesPorFecha(List<ChatMensajeDto> mensajes) {
        mensajes.sort(Comparator
                .comparing((ChatMensajeDto mensaje) -> mensaje.fecha, Comparator.nullsFirst(String::compareTo))
                .thenComparingLong(mensaje -> mensaje.idMensaje));
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_chat);

        idConversacion = getIntent().getIntExtra("id_conversacion", -1);
        if (idConversacion < 1) {
            Toast.makeText(this, "Conversación no válida", Toast.LENGTH_SHORT).show();
            finish();
            return;
        }
        if (getIntent().getStringExtra("contraparte_nombre") != null) {
            contraparteNombre = getIntent().getStringExtra("contraparte_nombre");
        }
        String fotoExtra = getIntent().getStringExtra("contraparte_foto");
        if (fotoExtra != null) {
            contraparteFoto = fotoExtra;
        }

        apiService = ApiClient.getApiService(this);
        authService = new AutenticacionService(this);

        recyclerView = findViewById(R.id.chat_recycler);
        etInput = findViewById(R.id.chat_input);
        btnSend = findViewById(R.id.chat_btn_send);
        btnBack = findViewById(R.id.chat_btn_back);
        progressBar = findViewById(R.id.chat_progress);
        TextView tvTitle = findViewById(R.id.chat_title);
        ivAvatar = findViewById(R.id.chat_avatar);

        if (tvTitle != null) tvTitle.setText(contraparteNombre);
        if (contraparteFoto != null && !contraparteFoto.trim().isEmpty()) {
            ImagenPerfil.mostrar(ivAvatar, contraparteFoto, this);
        }

        if (btnBack != null) btnBack.setOnClickListener(v -> finish());

        LinearLayoutManager lm = new LinearLayoutManager(this);
        lm.setStackFromEnd(true);
        recyclerView.setLayoutManager(lm);
        adapter = new ChatAdapter();
        recyclerView.setAdapter(adapter);

        if (btnSend != null) {
            btnSend.setBackgroundTintList(null);
            btnSend.setOnClickListener(v -> enviarMensaje());
        }

        SesionSocket.getInstance(this).setChatListener(this);
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (apiService != null && idConversacion > 0) {
            cargarMensajes();
        }
    }

    private void cargarMensajes() {
        long solicitud = ++solicitudMensajes;
        if (progressBar != null) progressBar.setVisibility(View.VISIBLE);

        apiService.obtenerMensajesConversacion(idConversacion, 50, null, null).enqueue(new Callback<ChatMensajesResponse>() {
            @Override
            public void onResponse(@NonNull Call<ChatMensajesResponse> call, @NonNull Response<ChatMensajesResponse> response) {
                if (isFinishing() || isDestroyed() || solicitud != solicitudMensajes) return;
                if (progressBar != null) progressBar.setVisibility(View.GONE);

                if (response.isSuccessful() && response.body() != null) {
                    List<ChatMensajeDto> lista = response.body().mensajes;
                    if (lista != null) {
                        adapter.setItems(lista);
                        if (recyclerView != null && !lista.isEmpty()) {
                            recyclerView.scrollToPosition(adapter.getItemCount() - 1);
                        }
                    }
                } else if (response.code() == 401) {
                    Toast.makeText(ChatActivity.this, "Sesión vencida", Toast.LENGTH_SHORT).show();
                    authService.cerrarSesion();
                    Intent i = new Intent(ChatActivity.this, LoginActivity.class);
                    i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
                    startActivity(i);
                    finish();
                } else {
                    String err = ApiErrorHelper.parseError(ChatActivity.this, null, response);
                    Toast.makeText(ChatActivity.this, err, Toast.LENGTH_LONG).show();
                }
            }

            @Override
            public void onFailure(@NonNull Call<ChatMensajesResponse> call, @NonNull Throwable t) {
                if (isFinishing() || isDestroyed() || solicitud != solicitudMensajes) return;
                if (progressBar != null) progressBar.setVisibility(View.GONE);
                String err = ApiErrorHelper.parseError(ChatActivity.this, t, null);
                Toast.makeText(ChatActivity.this, err, Toast.LENGTH_LONG).show();
            }
        });
    }

    private void enviarMensaje() {
        String texto = etInput != null ? etInput.getText().toString().trim() : "";
        if (texto.isEmpty()) return;
        if (texto.length() > 500) {
            etInput.setError("Máximo 500 caracteres");
            return;
        }

        btnSend.setEnabled(false);
        apiService.enviarMensaje(idConversacion, new ChatEnviarMensajeRequest(texto)).enqueue(new Callback<ChatEnviarMensajeResponse>() {
            @Override
            public void onResponse(@NonNull Call<ChatEnviarMensajeResponse> call, @NonNull Response<ChatEnviarMensajeResponse> response) {
                if (isFinishing() || isDestroyed()) return;
                btnSend.setEnabled(true);

                if (response.isSuccessful() && response.body() != null && response.body().mensaje != null) {
                    etInput.setText("");
                    List<ChatMensajeDto> unMensaje = new ArrayList<>();
                    unMensaje.add(response.body().mensaje);
                    adapter.agregarMensajesNuevos(unMensaje);
                    if (recyclerView != null) {
                        recyclerView.scrollToPosition(adapter.getItemCount() - 1);
                    }
                } else if (response.code() == 429) {
                    Toast.makeText(ChatActivity.this, "Límite excedido (máximo 30 mensajes por minuto). Intenta más tarde.", Toast.LENGTH_LONG).show();
                } else {
                    String err = ApiErrorHelper.parseError(ChatActivity.this, null, response);
                    Toast.makeText(ChatActivity.this, err, Toast.LENGTH_LONG).show();
                }
            }

            @Override
            public void onFailure(@NonNull Call<ChatEnviarMensajeResponse> call, @NonNull Throwable t) {
                if (isFinishing() || isDestroyed()) return;
                btnSend.setEnabled(true);
                String err = ApiErrorHelper.parseError(ChatActivity.this, t, null);
                Toast.makeText(ChatActivity.this, err, Toast.LENGTH_LONG).show();
            }
        });
    }

    @Override
    public void onChatMessageReceived(int idConv, long idMensaje) {
        if (idConv == idConversacion) {
            runOnUiThread(this::cargarMensajes);
        }
    }

    private class ChatAdapter extends RecyclerView.Adapter<ChatAdapter.ViewHolder> {
        private final List<ChatMensajeDto> items = new ArrayList<>();

        public void setItems(List<ChatMensajeDto> list) {
            items.clear();
            if (list != null) items.addAll(list);
            ordenarMensajesPorFecha(items);
            notifyDataSetChanged();
        }

        public void agregarMensajesNuevos(List<ChatMensajeDto> list) {
            if (list == null) return;
            for (ChatMensajeDto m : list) {
                boolean existe = false;
                for (ChatMensajeDto existente : items) {
                    if (existente.idMensaje == m.idMensaje) {
                        existe = true;
                        break;
                    }
                }
                if (!existe) items.add(m);
            }
            ordenarMensajesPorFecha(items);
            notifyDataSetChanged();
        }

        @NonNull
        @Override
        public ViewHolder onCreateViewHolder(@NonNull ViewGroup parent, int viewType) {
            LinearLayout container = new LinearLayout(ChatActivity.this);
            container.setLayoutParams(new RecyclerView.LayoutParams(
                    RecyclerView.LayoutParams.MATCH_PARENT, RecyclerView.LayoutParams.WRAP_CONTENT));
            container.setPadding(dp(8), dp(4), dp(8), dp(4));

            LinearLayout bubble = new LinearLayout(ChatActivity.this);
            bubble.setOrientation(LinearLayout.VERTICAL);
            bubble.setPadding(dp(12), dp(8), dp(12), dp(8));
            android.graphics.drawable.GradientDrawable bg = new android.graphics.drawable.GradientDrawable();
            bg.setCornerRadius(dp(12));
            bubble.setBackground(bg);

            LinearLayout.LayoutParams bubbleLp = new LinearLayout.LayoutParams(
                    LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
            bubble.setLayoutParams(bubbleLp);
            container.addView(bubble);

            return new ViewHolder(container, bubble);
        }

        @Override
        public void onBindViewHolder(@NonNull ViewHolder holder, int position) {
            ChatMensajeDto m = items.get(position);
            holder.tvText.setText(m.texto);
            holder.tvTime.setText(m.fecha != null ? m.fecha : "");

            LinearLayout.LayoutParams bubbleLp = (LinearLayout.LayoutParams) holder.bubble.getLayoutParams();
            android.graphics.drawable.GradientDrawable bg = (android.graphics.drawable.GradientDrawable) holder.bubble.getBackground();

            if (m.esMio) {
                holder.container.setGravity(android.view.Gravity.END);
                bubbleLp.gravity = android.view.Gravity.END;
                bg.setColor(getColor(R.color.tamalon_sand_strong));
                holder.tvText.setTextColor(getColor(R.color.tamalon_ink));
                holder.tvTime.setTextColor(getColor(R.color.tamalon_muted));
            } else {
                holder.container.setGravity(android.view.Gravity.START);
                bubbleLp.gravity = android.view.Gravity.START;
                bg.setColor(getColor(R.color.tamalon_surface));
                holder.tvText.setTextColor(getColor(R.color.tamalon_ink));
                holder.tvTime.setTextColor(getColor(R.color.tamalon_muted));
            }
            holder.bubble.setLayoutParams(bubbleLp);
        }

        @Override
        public int getItemCount() {
            return items.size();
        }

        class ViewHolder extends RecyclerView.ViewHolder {
            TextView tvText, tvTime;
            LinearLayout container, bubble;

            ViewHolder(LinearLayout container, LinearLayout bubble) {
                super(container);
                this.container = container;
                this.bubble = bubble;
                tvText = new TextView(ChatActivity.this);
                tvText.setTextSize(12.5f);
                bubble.addView(tvText);

                tvTime = new TextView(ChatActivity.this);
                tvTime.setTextSize(9f);
                tvTime.setPadding(0, dp(2), 0, 0);
                bubble.addView(tvTime);
            }
        }
    }

    private int dp(float valor) {
        return Math.round(valor * getResources().getDisplayMetrics().density);
    }
}
