# O entrypoint do mysql:8 carrega este arquivo no Bash na primeira inicialização.
# Substitui as permissões que a imagem concede à conta recém-criada.
(
    database_grant=${MYSQL_DATABASE//_/\\_}
    database_grant=${database_grant//%/\\%}
    database_grant=${database_grant//\`/\`\`}
    app_user=${MYSQL_USER//\`/\`\`}
    docker_process_sql <<SQL
REVOKE ALL PRIVILEGES, GRANT OPTION FROM \`${app_user}\`@'%';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX
ON \`${database_grant}\`.* TO \`${app_user}\`@'%';
SQL
)
