package br.com.drawbridge.todolist;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.datasource.embedded.EmbeddedDatabase;
import org.springframework.jdbc.datasource.embedded.EmbeddedDatabaseBuilder;
import org.springframework.jdbc.datasource.embedded.EmbeddedDatabaseType;

@Configuration(proxyBeanMethods = false)
@Profile("test")
public class H2TestDataSourceConfiguration {

	@Bean(destroyMethod = "shutdown")
	EmbeddedDatabase dataSource() {
		// Boot's datasource environment properties never bind to this test-only bean.
		return new EmbeddedDatabaseBuilder()
				.generateUniqueName(true)
				.setType(EmbeddedDatabaseType.H2)
				.build();
	}
}
