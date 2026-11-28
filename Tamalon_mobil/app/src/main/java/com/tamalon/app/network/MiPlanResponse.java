package com.tamalon.app.network;

import com.google.gson.annotations.SerializedName;
import java.util.List;

public class MiPlanResponse {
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

    @SerializedName("pago_demo_habilitado")
    public Boolean pagoDemoHabilitado;

    @SerializedName("pagos")
    public List<Object> pagos;
}
