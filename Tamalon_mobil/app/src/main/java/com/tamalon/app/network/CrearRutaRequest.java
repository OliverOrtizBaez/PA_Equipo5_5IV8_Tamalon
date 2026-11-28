package com.tamalon.app.network;

import com.google.gson.annotations.SerializedName;
import java.util.List;

public class CrearRutaRequest {
    @SerializedName("nombre")
    public String nombre;

    @SerializedName("dia_semana")
    public String diaSemana;

    @SerializedName("hora_inicio")
    public String horaInicio;

    @SerializedName("hora_fin")
    public String horaFin;

    @SerializedName("estado")
    public String estado;

    @SerializedName("waypoints")
    public List<WaypointDto> waypoints;

    public CrearRutaRequest(String nombre, String diaSemana, String horaInicio, String horaFin,
                            String estado, List<WaypointDto> waypoints) {
        this.nombre = nombre;
        this.diaSemana = diaSemana;
        this.horaInicio = horaInicio;
        this.horaFin = horaFin;
        this.estado = estado;
        this.waypoints = waypoints;
    }
}
