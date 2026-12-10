package com.studyhaven.realtime;

import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Configuration;
import org.springframework.messaging.simp.config.ChannelRegistration;
import org.springframework.messaging.simp.config.MessageBrokerRegistry;
import org.springframework.web.socket.config.annotation.*;

@Configuration
@EnableWebSocketMessageBroker
public class WebSocketConfig implements WebSocketMessageBrokerConfigurer {
    private final StompAuthInterceptor auth;
    private final List<String> origins;

    public WebSocketConfig(StompAuthInterceptor auth, @Value("${app.cors.allowed-origins}") List<String> origins) { this.auth = auth; this.origins = origins; }

    @Override public void registerStompEndpoints(StompEndpointRegistry r) { r.addEndpoint("/ws").setAllowedOrigins(origins.toArray(new String[0])); }

    @Override public void configureMessageBroker(MessageBrokerRegistry r) {
        r.enableSimpleBroker("/topic", "/queue");
        r.setApplicationDestinationPrefixes("/app");
        r.setUserDestinationPrefix("/user");
    }
    @Override public void configureClientInboundChannel(ChannelRegistration r) { r.interceptors(auth); }
    @Override public void configureWebSocketTransport(WebSocketTransportRegistration r) { r.setMessageSizeLimit(4 * 1024).setSendBufferSizeLimit(256 * 1024).setSendTimeLimit(10_000); }
}
