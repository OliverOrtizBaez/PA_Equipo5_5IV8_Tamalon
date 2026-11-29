package com.tamalon.app.network;

import com.google.gson.annotations.SerializedName;

public class ChatConversacionRequest {
    @SerializedName("id_vendedor")
    public int idVendedor;

    public ChatConversacionRequest(int idVendedor) {
        this.idVendedor = idVendedor;
    }
}
