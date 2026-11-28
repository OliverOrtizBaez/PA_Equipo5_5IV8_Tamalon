package com.tamalon.app.network;

import com.google.gson.annotations.SerializedName;

public class UbicacionMiaRequest {
    @SerializedName("latitud")
    public double latitud;

    @SerializedName("longitud")
    public double longitud;

    @SerializedName("precision_m")
    public Float precisionM;

    @SerializedName("velocidad_ms")
    public Float velocidadMs;

    @SerializedName("momento_utc")
    public String momentoUtc;

    public UbicacionMiaRequest(double latitud, double longitud) {
        this.latitud = latitud;
        this.longitud = longitud;
    }

    public UbicacionMiaRequest(double latitud, double longitud, Float precisionM) {
        this.latitud = latitud;
        this.longitud = longitud;
        this.precisionM = precisionM;
    }

    public UbicacionMiaRequest(double latitud, double longitud, Float precisionM, Float velocidadMs, String momentoUtc) {
        this.latitud = latitud;
        this.longitud = longitud;
        this.precisionM = precisionM;
        this.velocidadMs = velocidadMs;
        this.momentoUtc = momentoUtc;
    }
}
