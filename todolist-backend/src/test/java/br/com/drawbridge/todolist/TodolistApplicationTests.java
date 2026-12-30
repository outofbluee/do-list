package br.com.drawbridge.todolist;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.SQLException;

import javax.sql.DataSource;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

@SpringBootTest(properties = {
	"spring.datasource.url=jdbc:mysql://127.0.0.1:1/unused",
	"spring.datasource.username=unused",
	"spring.datasource.password=unused",
	"spring.datasource.driver-class-name=com.mysql.cj.jdbc.Driver"
})
@ActiveProfiles("test")
class TodolistApplicationTests {

	@Test
	void contextUsesInMemoryDatabaseEvenWithConflictingDatasourceProperties(@Autowired DataSource dataSource) throws SQLException {
		try (var connection = dataSource.getConnection()) {
			assertThat(connection.getMetaData().getURL()).startsWith("jdbc:h2:mem:");
		}
	}
}
