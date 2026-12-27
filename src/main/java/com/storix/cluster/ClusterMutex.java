package com.storix.cluster;

import java.util.concurrent.locks.ReentrantLock;
import org.springframework.stereotype.Component;

@Component
public class ClusterMutex extends ReentrantLock {}
