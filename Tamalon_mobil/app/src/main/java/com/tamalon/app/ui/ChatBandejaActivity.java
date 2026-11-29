package com.tamalon.app.ui;

import android.content.Intent;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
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
import com.tamalon.app.network.ChatBandejaResponse;
import com.tamalon.app.network.ChatConversacionDto;
import com.tamalon.app.network.SesionSocket;
import com.tamalon.app.service.AutenticacionService;

import java.util.ArrayList;
import java.util.List;

import retrofit2.Call;
import retrofit2.Callback;
import retrofit2.Response;

/**
 * Bandeja de mensajes de chat (Tamalon v2).
 * Muestra las conversaciones activas con la contraparte, último mensaje y contador de no leídos.
 */
public class ChatBandejaActivity extends AppCompatActivity implements SesionSocket.ChatNotificationListener {

    private ApiService apiService;
    private AutenticacionService authService;
    private RecyclerView recyclerView;
    private ProgressBar progressBar;
    private TextView tvEmpty, tvError;
    private Button btnBack;
    private BandejaAdapter adapter;
    private int usuarioId = -1;
    private String rol = "cliente", plan = "gratuito";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_chat_bandeja);

        usuarioId = getIntent().getIntExtra("usuario_id", -1);
        if (getIntent().getStringExtra("rol") != null) rol = getIntent().getStringExtra("rol");
        if (getIntent().getStringExtra("plan") != null) plan = getIntent().getStringExtra("plan");

        apiService = ApiClient.getApiService(this);
        authService = new AutenticacionService(this);

        recyclerView = findViewById(R.id.chat_bandeja_recycler);
        progressBar = findViewById(R.id.chat_bandeja_progress);
        tvEmpty = findViewById(R.id.chat_bandeja_empty);
        tvError = findViewById(R.id.chat_bandeja_error);
        btnBack = findViewById(R.id.chat_bandeja_btn_back);

        if (btnBack != null) btnBack.setOnClickListener(v -> finish());

        recyclerView.setLayoutManager(new LinearLayoutManager(this));
        adapter = new BandejaAdapter();
        recyclerView.setAdapter(adapter);

        SesionSocket.getInstance(this).setChatListener(this);
    }

    @Override
    protected void onResume() {
        super.onResume();
        cargarBandeja();
    }

    private void cargarBandeja() {
        if (progressBar != null) progressBar.setVisibility(View.VISIBLE);
        if (tvError != null) tvError.setVisibility(View.GONE);

        apiService.obtenerConversaciones(1, 20).enqueue(new Callback<ChatBandejaResponse>() {
            @Override
            public void onResponse(@NonNull Call<ChatBandejaResponse> call, @NonNull Response<ChatBandejaResponse> response) {
                if (isFinishing() || isDestroyed()) return;
                if (progressBar != null) progressBar.setVisibility(View.GONE);

                if (response.isSuccessful() && response.body() != null) {
                    List<ChatConversacionDto> lista = response.body().conversaciones;
                    if (lista == null || lista.isEmpty()) {
                        if (tvEmpty != null) tvEmpty.setVisibility(View.VISIBLE);
                        if (recyclerView != null) recyclerView.setVisibility(View.GONE);
                    } else {
                        if (tvEmpty != null) tvEmpty.setVisibility(View.GONE);
                        if (recyclerView != null) recyclerView.setVisibility(View.VISIBLE);
                        adapter.setItems(lista);
                    }
                } else if (response.code() == 401) {
                    Toast.makeText(ChatBandejaActivity.this, "Sesión vencida", Toast.LENGTH_SHORT).show();
                    authService.cerrarSesion();
                    Intent i = new Intent(ChatBandejaActivity.this, LoginActivity.class);
                    i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
                    startActivity(i);
                    finish();
                } else {
                    String err = ApiErrorHelper.parseError(ChatBandejaActivity.this, null, response);
                    if (tvError != null) {
                        tvError.setText(err);
                        tvError.setVisibility(View.VISIBLE);
                    }
                }
            }

            @Override
            public void onFailure(@NonNull Call<ChatBandejaResponse> call, @NonNull Throwable t) {
                if (isFinishing() || isDestroyed()) return;
                if (progressBar != null) progressBar.setVisibility(View.GONE);
                String err = ApiErrorHelper.parseError(ChatBandejaActivity.this, t, null);
                if (tvError != null) {
                    tvError.setText(err);
                    tvError.setVisibility(View.VISIBLE);
                }
            }
        });
    }

    @Override
    public void onChatMessageReceived(int idConversacion, long idMensaje) {
        runOnUiThread(this::cargarBandeja);
    }

    private class BandejaAdapter extends RecyclerView.Adapter<BandejaAdapter.ViewHolder> {
        private final List<ChatConversacionDto> items = new ArrayList<>();

        public void setItems(List<ChatConversacionDto> list) {
            items.clear();
            if (list != null) items.addAll(list);
            notifyDataSetChanged();
        }

        @NonNull
        @Override
        public ViewHolder onCreateViewHolder(@NonNull ViewGroup parent, int viewType) {
            LinearLayout card = new LinearLayout(ChatBandejaActivity.this);
            card.setOrientation(LinearLayout.HORIZONTAL);
            card.setPadding(dp(14), dp(12), dp(14), dp(12));
            card.setGravity(android.view.Gravity.CENTER_VERTICAL);
            android.graphics.drawable.GradientDrawable bg = new android.graphics.drawable.GradientDrawable();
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
            ChatConversacionDto dto = items.get(position);
            String nombre = (dto.contraparte != null && dto.contraparte.nombreCompleto != null) ? dto.contraparte.nombreCompleto : "Usuario";
            holder.tvName.setText(nombre);

            String textoUltimo = (dto.ultimoMensaje != null && dto.ultimoMensaje.texto != null) ? dto.ultimoMensaje.texto : "Sin mensajes";
            holder.tvLastMessage.setText(textoUltimo);

            if (dto.noLeidos > 0) {
                holder.tvBadge.setText(String.valueOf(dto.noLeidos));
                holder.tvBadge.setVisibility(View.VISIBLE);
            } else {
                holder.tvBadge.setVisibility(View.GONE);
            }

            if (dto.contraparte != null && dto.contraparte.fotoPerfil != null && !dto.contraparte.fotoPerfil.trim().isEmpty()) {
                ImagenPerfil.mostrar(holder.ivAvatar, dto.contraparte.fotoPerfil, ChatBandejaActivity.this);
            } else {
                holder.ivAvatar.setImageResource(R.drawable.ic_user);
            }

            holder.itemView.setOnClickListener(v -> {
                Intent i = new Intent(ChatBandejaActivity.this, ChatActivity.class);
                i.putExtra("id_conversacion", dto.idConversacion);
                i.putExtra("contraparte_nombre", nombre);
                i.putExtra("contraparte_foto", dto.contraparte != null ? dto.contraparte.fotoPerfil : "");
                i.putExtra("usuario_id", usuarioId);
                i.putExtra("rol", rol);
                i.putExtra("plan", plan);
                startActivity(i);
            });
        }

        @Override
        public int getItemCount() {
            return items.size();
        }

        class ViewHolder extends RecyclerView.ViewHolder {
            ImageView ivAvatar;
            TextView tvName, tvLastMessage, tvBadge;

            ViewHolder(LinearLayout root) {
                super(root);
                ivAvatar = new ImageView(ChatBandejaActivity.this);
                int sz = dp(46);
                LinearLayout.LayoutParams lpImg = new LinearLayout.LayoutParams(sz, sz);
                ivAvatar.setLayoutParams(lpImg);
                ivAvatar.setBackgroundResource(R.drawable.bg_circle);
                ivAvatar.setScaleType(ImageView.ScaleType.CENTER_CROP);
                root.addView(ivAvatar);

                LinearLayout info = new LinearLayout(ChatBandejaActivity.this);
                info.setOrientation(LinearLayout.VERTICAL);
                LinearLayout.LayoutParams lpInfo = new LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f);
                lpInfo.setMarginStart(dp(12));
                info.setLayoutParams(lpInfo);

                tvName = new TextView(ChatBandejaActivity.this);
                tvName.setTextColor(getColor(R.color.tamalon_ink));
                tvName.setTextSize(13.5f);
                tvName.setTypeface(null, android.graphics.Typeface.BOLD);
                info.addView(tvName);

                tvLastMessage = new TextView(ChatBandejaActivity.this);
                tvLastMessage.setTextColor(getColor(R.color.tamalon_muted));
                tvLastMessage.setTextSize(11f);
                tvLastMessage.setPadding(0, dp(2), 0, 0);
                info.addView(tvLastMessage);

                root.addView(info);

                tvBadge = new TextView(ChatBandejaActivity.this);
                tvBadge.setBackgroundResource(R.drawable.bg_badge);
                tvBadge.setTextColor(getColor(R.color.tamalon_field_text));
                tvBadge.setTextSize(10f);
                tvBadge.setTypeface(null, android.graphics.Typeface.BOLD);
                tvBadge.setGravity(android.view.Gravity.CENTER);
                tvBadge.setPadding(dp(8), dp(3), dp(8), dp(3));
                root.addView(tvBadge);
            }
        }
    }

    private int dp(float valor) {
        return Math.round(valor * getResources().getDisplayMetrics().density);
    }
}
