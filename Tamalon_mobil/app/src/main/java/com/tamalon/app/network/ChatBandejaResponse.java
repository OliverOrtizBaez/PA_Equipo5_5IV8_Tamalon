package com.tamalon.app.network;

import com.google.gson.annotations.SerializedName;
import java.util.List;

public class ChatBandejaResponse {
    @SerializedName("conversaciones")
    public List<ChatConversacionDto> conversaciones;

    @SerializedName("total")
    public int total;

    @SerializedName("pagina")
    public int pagina;

    @SerializedName("limite")
    public int limite;
}
