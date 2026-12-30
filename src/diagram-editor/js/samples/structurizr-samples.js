const STRUCTURIZR_SAMPLES = {
  banking: ["Internet banking — 3 view", `workspace "Internet banking" "Sample C4 model" {

    model {
        customer = person "Customer" "A retail bank customer"
        support = person "Support staff" "Handles customer enquiries"

        banking = softwareSystem "Internet banking" "Lets customers view accounts and pay" {
            web = container "Web application" "Delivers the single-page app" "Java, Spring MVC"
            spa = container "Single-page app" "Banking features in the browser" "TypeScript, React"
            api = container "API application" "Provides banking functions as JSON" "Java, Spring Boot" {
                signin = component "Sign-in controller" "Signs users in" "Spring MVC"
                accounts = component "Accounts controller" "Lists accounts" "Spring MVC"
                security = component "Security component" "Verifies passwords" "Spring Bean"
            }
            db = container "Database" "Stores users and sessions" "PostgreSQL" "Database"
        }

        core = softwareSystem "Core banking" "Stores accounts and transactions" "External"
        mail = softwareSystem "Email system" "Sends notifications" "External"

        customer -> web "Visits" "HTTPS"
        customer -> spa "Views balances, makes payments"
        support -> core "Uses"
        web -> spa "Delivers"
        spa -> signin "Signs in" "JSON/HTTPS"
        spa -> accounts "Reads accounts" "JSON/HTTPS"
        signin -> security "Uses"
        security -> db "Reads users" "JDBC"
        accounts -> core "Reads accounts" "XML/HTTPS"
        api -> mail "Sends email" "SMTP"
        mail -> customer "Sends email to"
    }

    views {
        systemContext banking "context" {
            include *
            autoLayout lr
        }
        container banking "containers" {
            include *
            autoLayout lr
        }
        component api "components" {
            include *
            autoLayout tb
        }
        styles {
            element "External" {
                background #8a8a8a
                color #ffffff
            }
            element "Database" {
                shape Cylinder
            }
        }
    }
}`],
  auto: ["Tự sinh view (không khai báo views)", `workspace "Order platform" {
    !identifiers hierarchical

    model {
        buyer = person "Buyer"
        shop = softwareSystem "Shop" {
            web = container "Web" "Storefront" "Next.js"
            orders = container "Orders" "Order API" "Go"
            db = container "Orders DB" "" "PostgreSQL" "Database"
            web -> orders "Places orders"
            orders -> db "Stores orders"
        }
        pay = softwareSystem "Payment provider"
        buyer -> shop.web "Buys products"
        shop.orders -> pay "Charges cards"
    }
}`],
  deployment: ["Deployment (Live, UAT) & Dynamic", `workspace "Order Platform Deployment" "Sample deployment and dynamic views" {

    model {
        customer = person "Customer" "Places orders online"

        shop = softwareSystem "Order platform" "Handles online orders" {
            web = container "Web app" "Storefront UI" "React"
            api = container "Order API" "Processes checkout and orders" "Go"
            db = container "Orders DB" "Stores order records" "PostgreSQL" "Database"
        }

        payment = softwareSystem "Payment gateway" "Charges cards" "External"

        customer -> web "Uses" "HTTPS"
        web -> api "Submits order" "JSON/HTTPS"
        api -> db "Reads and writes" "SQL"
        api -> payment "Authorizes payment" "HTTPS"

        deploymentEnvironment "Live" {
            deploymentNode "Cloud Region A" "Primary production region" "Cloud" {
                lb = infrastructureNode "Load Balancer" "TLS termination and routing" "Nginx"
                deploymentNode "App Cluster" "Auto-scaled containers" "Kubernetes" {
                    instances "3"
                    w = containerInstance web
                    containerInstance api
                }
                lb -> w "Routes traffic" "HTTPS"
                deploymentNode "Primary RDS" "Multi-AZ database" "PostgreSQL 16" {
                    instances "2"
                    containerInstance db
                }
            }
            deploymentNode "External Services" "" "SaaS" {
                softwareSystemInstance payment
            }
        }

        deploymentEnvironment "UAT" {
            deploymentNode "Staging VM" "Single-node test environment" "Linux" {
                containerInstance web
                containerInstance api
                containerInstance db
            }
            deploymentNode "Sandbox" "" "SaaS" {
                softwareSystemInstance payment
            }
        }
    }

    views {
        deployment shop "Live" "live-deploy" {
            include *
            autoLayout lr
        }
        deployment shop "UAT" "uat-deploy" {
            include *
            autoLayout tb
        }
        dynamic shop "checkout-flow" "Checkout flow" {
            title "Dynamic: Checkout flow"
            customer -> web "Clicks checkout"
            web -> api "POST /orders"
            api -> payment "Authorizes card"
            api -> db "Inserts paid order"
            autoLayout lr
        }
        styles {
            element "External" {
                background #8a8a8a
                color #ffffff
            }
            element "Database" {
                shape Cylinder
            }
        }
    }
}`],
  broken: ["Mã lỗi — thử báo lỗi", `workspace {
    model {
        user = person "User"
        app = softwareSystem "App"
        user -> missing "Uses"
    }
    views {
        systemContext app {
            include *
        }
    }
`],
};
