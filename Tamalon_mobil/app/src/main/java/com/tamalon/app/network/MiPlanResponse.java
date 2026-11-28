package com.tamalon.app.network;

import com.google.gson.annotations.SerializedName;
import java.util.List;

public class MiPlanResponse {
    @SerializedName("rol")
    public String rol;

    @SerializedName("tipo")
    public String tipo;

    @SerializedName("plan")
    public String plan;

    @SerializedName("es_premium")
    public boolean esPremium;

    @SerializedName("premium_desde")
    public String premiumDesde;

    @SerializedName("precio")
    public double precio;

    @SerializedName("moneda")
    public String moneda;

    @SerializedName("pago_simulado_habilitado")
    public Boolean pagoSimuladoHabilitado;

    @SerializedName("pagos")
    public List<Object> pagos;
}
