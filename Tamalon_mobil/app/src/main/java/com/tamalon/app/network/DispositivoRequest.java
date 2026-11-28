package com.tamalon.app.network;

import com.google.gson.annotations.SerializedName;

public class DispositivoRequest {
    @SerializedName("token_push")
    public String tokenPush;

    @SerializedName("plataforma")
    public String plataforma;

    public DispositivoRequest(String tokenPush, String plataforma) {
        this.tokenPush = tokenPush;
        this.plataforma = plataforma;
    }
}
