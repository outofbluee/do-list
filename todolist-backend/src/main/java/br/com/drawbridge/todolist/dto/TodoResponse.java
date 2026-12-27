package br.com.drawbridge.todolist.dto;

public record TodoResponse(Long id, String name, String description, boolean done, int priority) {
}
